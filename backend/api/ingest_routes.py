from fastapi import APIRouter, Header, HTTPException, Request
from typing import Optional, Dict, Any
from pathlib import Path
import wave
import datetime as dt
import os
from sqlmodel import Session as DBSession

from models import Session as SessionModel, engine
from offline.offline_worker import OfflineProcessor

router = APIRouter()

UPLOAD_DIR = (Path(__file__).resolve().parents[1] / "data" / "audio" / "uploads").resolve()
INGEST_DIR = UPLOAD_DIR / "ingest"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
INGEST_DIR.mkdir(parents=True, exist_ok=True)

ingest_status: Dict[str, Dict[str, Any]] = {}


def _parse_bool(value: str) -> bool:
    return str(value).strip().lower() in {"1", "true", "yes", "y"}


@router.post("/pcm")
async def ingest_pcm(
    request: Request,
    x_session_id: str = Header(..., alias="X-Session-Id"),
    x_chunk_index: int = Header(..., alias="X-Chunk-Index"),
    x_is_final: str = Header(..., alias="X-Is-Final"),
    x_sample_rate: int = Header(..., alias="X-Sample-Rate"),
    x_channels: int = Header(..., alias="X-Channels"),
    x_bit_depth: int = Header(..., alias="X-Bit-Depth"),
    x_pcm_format: str = Header(..., alias="X-PCM-Format"),
    x_filename: Optional[str] = Header(None, alias="X-Filename"),
    x_device_id: Optional[str] = Header(None, alias="X-Device-Id"),
):
    if x_sample_rate != 16000 or x_channels != 1 or x_bit_depth != 16 or x_pcm_format != "s16le":
        raise HTTPException(status_code=400, detail="Unsupported PCM format")

    is_final = _parse_bool(x_is_final)
    pcm_path = INGEST_DIR / f"{x_session_id}.pcm"
    data = await request.body()

    with open(pcm_path, "ab") as f:
        f.write(data)

    status = ingest_status.setdefault(
        x_session_id,
        {
            "status": "receiving",
            "received_bytes": 0,
            "chunks": 0,
            "wav_path": None,
            "utterance_count": 0,
            "harmful_count": 0,
            "message": "receiving",
        },
    )
    status["received_bytes"] += len(data)
    status["chunks"] += 1
    status["status"] = "receiving"
    status["message"] = f"received chunk {x_chunk_index}"

    if not is_final:
        return {"status": "receiving", "received_bytes": status["received_bytes"], "chunks": status["chunks"]}

    # Final chunk: assemble WAV
    status["status"] = "processing"
    status["message"] = "assembling wav"
    wav_path = UPLOAD_DIR / f"{x_session_id}.wav"

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit
        wf.setframerate(16000)
        with open(pcm_path, "rb") as pf:
            while True:
                chunk = pf.read(4096)
                if not chunk:
                    break
                wf.writeframes(chunk)

    status["wav_path"] = str(wav_path)
    status["message"] = "processing offline"

    # Create/update session and run offline processing (sync for MVP)
    processor = OfflineProcessor()
    utterances = processor.process(str(wav_path), x_session_id)
    harmful_count = sum(1 for u in utterances if u.get("harmful_flag", False))

    with DBSession(engine) as db:
        session = db.get(SessionModel, x_session_id)
        now = dt.datetime.utcnow()
        if session is None:
            session = SessionModel(
                session_id=x_session_id,
                device_id=x_device_id or "esp32",
                start_time=now,
                end_time=now,
                audio_path=str(wav_path),
                harmful_count=harmful_count,
            )
            db.add(session)
        else:
            session.end_time = now
            session.audio_path = str(wav_path)
            session.harmful_count = harmful_count
            if x_device_id:
                session.device_id = x_device_id
            db.add(session)
        db.commit()

    status["status"] = "completed"
    status["utterance_count"] = len(utterances)
    status["harmful_count"] = harmful_count
    status["message"] = "completed"

    return {
        "status": "completed",
        "received_bytes": status["received_bytes"],
        "chunks": status["chunks"],
        "wav_path": status["wav_path"],
        "utterance_count": status["utterance_count"],
        "harmful_count": status["harmful_count"],
    }


@router.get("/status/{session_id}")
async def ingest_status_detail(session_id: str):
    if session_id not in ingest_status:
        raise HTTPException(status_code=404, detail="Session not found")
    return ingest_status[session_id]
