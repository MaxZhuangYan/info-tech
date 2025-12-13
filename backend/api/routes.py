from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session as DBSession, select
from typing import List
from models import Session, Utterance, get_session
from pydantic import BaseModel
from datetime import datetime
from offline.cos_uploader import COSUploader
from config import settings

router = APIRouter()
cos_uploader = COSUploader() if settings.tencent_cos_bucket else None


@router.get("/health")
async def health_check():
    """Health check endpoint for Docker"""
    return {"status": "healthy", "service": "family-backend"}


# Response models
class SessionResponse(BaseModel):
    session_id: str
    device_id: str
    start_time: datetime
    end_time: datetime | None
    audio_path: str | None
    audio_url: str | None
    harmful_count: int
    duration_seconds: float | None

    class Config:
        from_attributes = True


class UtteranceResponse(BaseModel):
    id: str
    session_id: str
    start: float
    end: float
    speaker: str
    text: str
    harmful_flag: bool

    class Config:
        from_attributes = True


class SessionDetailResponse(SessionResponse):
    utterances: List[UtteranceResponse]


@router.get("/sessions", response_model=List[SessionResponse])
async def get_sessions(db: DBSession = Depends(get_session)):
    """
    Get list of all sessions

    Returns:
        List of sessions with metadata
    """
    statement = select(Session).order_by(Session.start_time.desc())
    sessions = db.exec(statement).all()

    # Calculate duration for each session
    response = []
    for session in sessions:
        duration = None
        if session.end_time and session.start_time:
            duration = (session.end_time - session.start_time).total_seconds()
        audio_url = None
        if cos_uploader and session.cos_key:
            play_ttl = getattr(settings, "cos_presign_play_expire_seconds", 3600)
            audio_url = cos_uploader.generate_presigned_url(session.cos_key, play_ttl)

        response.append(
            SessionResponse(
                session_id=session.session_id,
                device_id=session.device_id,
                start_time=session.start_time,
                end_time=session.end_time,
                audio_path=session.audio_path,
                audio_url=audio_url,
                harmful_count=session.harmful_count,
                duration_seconds=duration,
            )
        )

    return response


@router.get("/sessions/{session_id}", response_model=SessionDetailResponse)
async def get_session_detail(session_id: str, db: DBSession = Depends(get_session)):
    """
    Get detailed information for a specific session

    Args:
        session_id: Session identifier

    Returns:
        Session details with all utterances
    """
    # Get session
    session = db.get(Session, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # Get utterances
    statement = select(Utterance).where(
        Utterance.session_id == session_id
    ).order_by(Utterance.start)
    utterances = db.exec(statement).all()

    # Calculate duration
    duration = None
    if session.end_time and session.start_time:
        duration = (session.end_time - session.start_time).total_seconds()
    audio_url = None
    if cos_uploader and session.cos_key:
        play_ttl = getattr(settings, "cos_presign_play_expire_seconds", 3600)
        audio_url = cos_uploader.generate_presigned_url(session.cos_key, play_ttl)

    # Build response
    utterance_responses = [
        UtteranceResponse(
            id=utt.id,
            session_id=utt.session_id,
            start=utt.start,
            end=utt.end,
            speaker=utt.speaker,
            text=utt.text,
            harmful_flag=utt.harmful_flag,
        )
        for utt in utterances
    ]

    return SessionDetailResponse(
        session_id=session.session_id,
        device_id=session.device_id,
        start_time=session.start_time,
        end_time=session.end_time,
        audio_path=session.audio_path,
        audio_url=audio_url,
        harmful_count=session.harmful_count,
        duration_seconds=duration,
        utterances=utterance_responses,
    )


@router.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "ok"}
