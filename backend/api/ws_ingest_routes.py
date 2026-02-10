"""
WebSocket PCM Ingest - Long connection streaming upload
替代 HTTP POST /api/ingest/pcm 的长连接方案，解决每片 HTTP 请求开销导致的堆积问题
"""
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException, Query, BackgroundTasks
from typing import Optional, Dict, Any
from pathlib import Path
import asyncio
import wave
import datetime as dt
import struct
import logging
import json
from sqlmodel import Session as DBSession

from models import Session as SessionModel, engine
from offline.offline_worker import OfflineProcessor
from config import settings

logger = logging.getLogger(__name__)

router = APIRouter()


def _append_pcm_chunk(pcm_path: Path, payload: bytes) -> None:
    """Synchronous disk append — runs in thread pool so it doesn't block the event loop."""
    with open(pcm_path, "ab") as f:
        f.write(payload)


def _pcm_to_wav(pcm_path: Path, wav_path: Path) -> None:
    """Convert raw PCM file to WAV (16kHz, 16-bit, mono). Runs in thread pool."""
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(16000)
        with open(pcm_path, "rb") as pf:
            while True:
                chunk = pf.read(4096)
                if not chunk:
                    break
                wf.writeframes(chunk)

UPLOAD_DIR = (Path(__file__).resolve().parents[1] / "data" / "audio" / "uploads").resolve()
INGEST_DIR = UPLOAD_DIR / "ingest"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
INGEST_DIR.mkdir(parents=True, exist_ok=True)

# WebSocket session状态 (复用 HTTP 版本的 ingest_status 逻辑)
# Structure: {
#   "session_id": {
#     "status": "receiving" | "processing" | "completed" | "error",
#     "expected_next_index": int,
#     "received_bytes": int,
#     "chunks": int,
#     "wav_path": str | None,
#     ...
#   }
# }
ws_ingest_status: Dict[str, Dict[str, Any]] = {}


def _verify_ws_device_token(device_token: Optional[str]) -> bool:
    """验证 WebSocket 连接的 device token"""
    if settings.device_ingest_token:
        return device_token == settings.device_ingest_token
    return True  # 如果没有配置 token，默认允许


def _process_audio_background_ws(session_id: str, wav_path: str, device_id: Optional[str]):
    """
    Background task for WebSocket - identical to HTTP version
    """
    try:
        logger.info(f"[WS] Background processing started for session {session_id}")
        processor = OfflineProcessor()
        utterances = processor.process(wav_path, session_id)
        harmful_count = sum(1 for u in utterances if u.get("harmful_flag", False))

        # Update session in database
        with DBSession(engine) as db:
            session = db.get(SessionModel, session_id)
            now = dt.datetime.utcnow()
            if session is None:
                session = SessionModel(
                    session_id=session_id,
                    device_id=device_id or "esp32-ws",
                    start_time=now,
                    end_time=now,
                    audio_path=wav_path,
                    harmful_count=harmful_count,
                )
                db.add(session)
            else:
                session.end_time = now
                session.audio_path = wav_path
                session.harmful_count = harmful_count
                if device_id:
                    session.device_id = device_id
                db.add(session)
            db.commit()

        # Update status dict
        if session_id in ws_ingest_status:
            ws_ingest_status[session_id]["status"] = "completed"
            ws_ingest_status[session_id]["utterance_count"] = len(utterances)
            ws_ingest_status[session_id]["harmful_count"] = harmful_count
            ws_ingest_status[session_id]["message"] = "completed"

        logger.info(f"[WS] Background processing completed for session {session_id}: {len(utterances)} utterances, {harmful_count} harmful")

    except Exception as e:
        logger.error(f"[WS] Background processing failed for session {session_id}: {e}", exc_info=True)
        if session_id in ws_ingest_status:
            ws_ingest_status[session_id]["status"] = "error"
            ws_ingest_status[session_id]["message"] = f"Error: {str(e)[:200]}"


@router.websocket("/pcm")
async def ws_ingest_pcm(
    websocket: WebSocket,
    device_token: Optional[str] = Query(None),
    session_id: Optional[str] = Query(None),
    device_id: Optional[str] = Query(None),
):
    """
    WebSocket PCM 分片上传端点

    协议：
    - 连接时通过 query parameter 传入 device_token, session_id, device_id
    - 每个二进制消息格式：
      [0:4]   chunk_index (uint32 big-endian)
      [4]     flags (bit0=is_final)
      [5:]    PCM payload (s16le, 16kHz, mono, 16-bit)
    - 服务端返回文本 JSON ACK:
      {"ok": true, "chunk_index": N}
      或错误：{"ok": false, "error": "...", "expected": N}
    - 收到 final=1 后返回：
      {"final": true, "audio_url": "..."}
    """
    # Step 1: 验证 token
    if not _verify_ws_device_token(device_token):
        logger.warning(f"[WS] Unauthorized connection attempt with token: {device_token}")
        await websocket.close(code=1008, reason="Unauthorized: Invalid device token")
        return

    # Step 2: 验证 session_id
    if not session_id:
        logger.warning(f"[WS] Connection attempt without session_id")
        await websocket.close(code=1002, reason="Missing session_id parameter")
        return

    # Accept connection
    await websocket.accept()
    logger.info(f"[WS] Connection accepted for session {session_id}, device {device_id}")

    # Initialize session status
    pcm_path = INGEST_DIR / f"{session_id}.pcm"
    status = ws_ingest_status.setdefault(
        session_id,
        {
            "status": "receiving",
            "expected_next_index": 0,
            "received_bytes": 0,
            "chunks": 0,
            "wav_path": None,
            "utterance_count": 0,
            "harmful_count": 0,
            "message": "receiving",
        },
    )

    try:
        while True:
            # Receive binary message
            data = await websocket.receive_bytes()

            # Parse frame header (5 bytes minimum)
            if len(data) < 5:
                await websocket.send_text(json.dumps({
                    "ok": False,
                    "error": "Invalid frame: too short (min 5 bytes)"
                }))
                continue

            # Parse header
            chunk_index = struct.unpack('>I', data[0:4])[0]  # uint32 big-endian
            flags = data[4]
            is_final = bool(flags & 0x01)
            pcm_payload = data[5:]

            logger.info(f"[WS] Session {session_id}: received chunk {chunk_index}, is_final={is_final}, payload_size={len(pcm_payload)}")

            expected = status["expected_next_index"]

            # Idempotency: duplicate chunk (retry)
            if chunk_index < expected:
                logger.info(f"[WS] Session {session_id}: Duplicate chunk {chunk_index} (expected {expected}), treating as retry")
                await websocket.send_text(json.dumps({
                    "ok": True,
                    "chunk_index": chunk_index,
                    "message": "duplicate (idempotent)"
                }))
                continue

            # Ordering: out-of-order chunk
            if chunk_index > expected:
                logger.warning(f"[WS] Session {session_id}: Out-of-order chunk {chunk_index} (expected {expected})")
                await websocket.send_text(json.dumps({
                    "ok": False,
                    "error": "out_of_order",
                    "chunk_index": chunk_index,
                    "expected": expected
                }))
                continue

            # Valid chunk: update state and ACK immediately (before disk write)
            status["received_bytes"] += len(pcm_payload)
            status["chunks"] += 1
            status["expected_next_index"] = chunk_index + 1
            status["message"] = f"received chunk {chunk_index}"

            # ACK first, then write async — prevents blocking the ESP32
            if not is_final:
                await websocket.send_text(json.dumps({
                    "ok": True,
                    "chunk_index": chunk_index,
                    "received_bytes": status["received_bytes"]
                }))
                # Async disk write after ACK
                await asyncio.to_thread(_append_pcm_chunk, pcm_path, pcm_payload)
                continue

            # Final chunk: ACK immediately, then assemble WAV async
            logger.info(f"[WS] Session {session_id}: Final chunk received, assembling WAV")
            status["status"] = "processing"
            status["message"] = "assembling wav"
            wav_path = UPLOAD_DIR / f"{session_id}.wav"

            # Build audio_url
            audio_filename = f"{session_id}.wav"
            if settings.public_base_url:
                audio_url = f"{settings.public_base_url}/media/{audio_filename}"
            else:
                audio_url = f"http://43.142.49.126:9000/media/{audio_filename}"

            # ACK final immediately — device gets audio_url without waiting for disk
            await websocket.send_text(json.dumps({
                "ok": True,
                "final": True,
                "session_id": session_id,
                "audio_url": audio_url,
                "received_bytes": status["received_bytes"],
                "chunks": status["chunks"]
            }))

            # Async: write final chunk to disk, convert PCM→WAV, then trigger ASR
            async def _finalize():
                await asyncio.to_thread(_append_pcm_chunk, pcm_path, pcm_payload)
                await asyncio.to_thread(_pcm_to_wav, pcm_path, wav_path)
                status["wav_path"] = str(wav_path)
                status["message"] = "processing in background"
                asyncio.create_task(asyncio.to_thread(
                    _process_audio_background_ws,
                    session_id=session_id,
                    wav_path=str(wav_path),
                    device_id=device_id
                ))

            asyncio.create_task(_finalize())

            # Close connection gracefully after final
            await websocket.close(code=1000, reason="Session completed")
            logger.info(f"[WS] Session {session_id} completed and closed")
            break

    except WebSocketDisconnect:
        logger.info(f"[WS] Client disconnected for session {session_id}")
        # 断线处理：标记为未完成（可选：设置超时 finalize）
        if session_id in ws_ingest_status and ws_ingest_status[session_id]["status"] == "receiving":
            ws_ingest_status[session_id]["status"] = "disconnected"
            ws_ingest_status[session_id]["message"] = "client disconnected before final"
    except Exception as e:
        logger.error(f"[WS] Error in session {session_id}: {e}", exc_info=True)
        try:
            await websocket.send_text(json.dumps({
                "ok": False,
                "error": "server_error",
                "message": str(e)[:200]
            }))
        except:
            pass
        finally:
            await websocket.close(code=1011, reason="Internal server error")


@router.get("/ws/status/{session_id}")
async def ws_ingest_status_detail(session_id: str):
    """查询 WebSocket session 状态（用于调试）"""
    if session_id not in ws_ingest_status:
        raise HTTPException(status_code=404, detail="Session not found")
    return ws_ingest_status[session_id]
