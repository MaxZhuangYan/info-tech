from fastapi import WebSocket, WebSocketDisconnect
import json
import logging
from backend.ingest.session_manager import SessionManager
from backend.ingest.audio_writer import AudioWriter
from backend.realtime.tencent_asr import TencentRealtimeASR
from backend.realtime.llm_harmful_detector import LLMHarmfulDetector
from backend.realtime.harmful_rules import is_harmful
from backend.config import settings

logger = logging.getLogger(__name__)


class WebSocketHandler:
    """Handles WebSocket connections from devices"""

    def __init__(self):
        self.session_manager = SessionManager()

    async def handle_connection(self, websocket: WebSocket):
        """
        Handle WebSocket connection lifecycle

        Args:
            websocket: WebSocket connection
        """
        await websocket.accept()
        logger.info("WebSocket connection accepted")

        # Initialize components
        audio_writer = AudioWriter(settings.audio_storage_path)
        asr_client = TencentRealtimeASR()  # 使用腾讯云 ASR
        llm_detector = LLMHarmfulDetector()  # LLM 有害语检测

        session_id = None
        device_id = None
        harmful_count = 0

        try:
            # 先不连接 ASR，等收到 start_session 后再连接
            pass

            while True:
                # Receive data from device
                data = await websocket.receive()

                # Handle text messages (control commands)
                if "text" in data:
                    message = json.loads(data["text"])
                    msg_type = message.get("type")

                    if msg_type == "start_session":
                        device_id = message.get("device_id")
                        session_id = self.session_manager.create_session(device_id)
                        await audio_writer.start_recording(session_id)

                        # 连接腾讯云 ASR
                        await asr_client.connect(voice_id=session_id)

                        # Send confirmation
                        await websocket.send_json({
                            "type": "session_started",
                            "session_id": session_id
                        })
                        logger.info(f"Session started: {session_id}")

                    elif msg_type == "end_session":
                        if session_id:
                            audio_path = await audio_writer.stop_recording()
                            self.session_manager.end_session(
                                session_id, audio_path, harmful_count
                            )

                            # Send confirmation
                            await websocket.send_json({
                                "type": "session_ended",
                                "session_id": session_id
                            })
                            logger.info(f"Session ended: {session_id}")

                            # Trigger offline processing
                            # TODO: Add to task queue for offline processing
                            from backend.offline.offline_worker import OfflineProcessor
                            processor = OfflineProcessor()
                            # This should be done asynchronously in production
                            # For now, we just log it
                            logger.info(f"Triggering offline processing for {session_id}")

                            session_id = None
                            harmful_count = 0

                # Handle binary data (audio frames)
                elif "bytes" in data:
                    audio_data = data["bytes"]

                    # Write audio to file
                    await audio_writer.write_audio(audio_data)

                    # Send to realtime ASR
                    await asr_client.send_audio(audio_data)

                    # Check for ASR results
                    asr_result = await asr_client.get_text()
                    if asr_result:
                        text = asr_result.get("text", "")
                        is_final = asr_result.get("is_final", False)
                        logger.info(f"ASR result: {text} (final: {is_final})")

                        # 只对最终结果进行有害语检测（避免频繁调用 LLM）
                        if is_final and text.strip():
                            # 先用关键词快速检测
                            keyword_harmful = is_harmful(text)

                            # 使用 LLM 进行更精确的检测
                            llm_result = await llm_detector.detect(text)
                            llm_harmful = llm_result.get("is_harmful", False)
                            severity = llm_result.get("severity", 0)

                            # 如果任一方法检测到有害语句，则触发警告
                            if keyword_harmful or llm_harmful:
                                harmful_count += 1

                                # 根据严重程度决定振动模式
                                # severity >= 4: 强烈振动，>= 3: 中等振动，< 3: 轻微振动
                                vibration_pattern = min(severity, 5)

                                # Send vibration command to device
                                await websocket.send_json({
                                    "type": "vibrate",
                                    "pattern": vibration_pattern,
                                    "text": text,
                                    "severity": severity,
                                    "category": llm_result.get("category", ""),
                                    "explanation": llm_result.get("explanation", "")
                                })
                                logger.warning(
                                    f"Harmful content detected: '{text}' "
                                    f"(severity: {severity}, category: {llm_result.get('category')})"
                                )

        except WebSocketDisconnect:
            logger.info("WebSocket disconnected")
            # Clean up if session is still active
            if session_id:
                audio_path = await audio_writer.stop_recording()
                if audio_path:
                    self.session_manager.end_session(
                        session_id, audio_path, harmful_count
                    )

        except Exception as e:
            logger.error(f"WebSocket error: {e}", exc_info=True)

        finally:
            await asr_client.disconnect()
