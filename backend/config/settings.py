from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    """Application settings"""

    # Database
    database_url: str = "sqlite:///./familymvp.db"

    # Audio storage
    audio_storage_path: str = "./data/audio"

    # WebSocket
    ws_host: str = "0.0.0.0"
    ws_port: int = 8000

    # Realtime ASR (placeholder for API keys)
    realtime_asr_api_key: Optional[str] = None
    realtime_asr_endpoint: Optional[str] = None

    # Offline ASR (placeholder)
    offline_asr_api_key: Optional[str] = None

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
