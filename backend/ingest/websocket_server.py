from fastapi import WebSocket, WebSocketDisconnect
import json
import logging
from backend.ingest.session_manager import SessionManager
from backend.ingest.audio_writer import AudioWriter
from backend.realtime.realtime_asr import RealtimeASR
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
        asr_client = RealtimeASR(
            api_key=settings.realtime_asr_api_key,
            endpoint=settings.realtime_asr_endpoint,
        )

        session_id = None
        device_id = None
        harmful_count = 0

        try:
            await asr_client.connect()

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
                        logger.info(f"ASR result: {text}")

                        # Check for harmful content
                        if is_harmful(text):
                            harmful_count += 1

                            # Send vibration command to device
                            await websocket.send_json({
                                "type": "vibrate",
                                "pattern": 1
                            })
                            logger.warning(f"Harmful content detected: {text}")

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
