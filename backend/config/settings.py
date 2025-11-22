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

    # Tencent Cloud ASR
    tencent_secret_id: str = "REDACTED_TENCENT_SECRET_ID"
    tencent_secret_key: str = "REDACTED_TENCENT_SECRET_KEY"
    tencent_asr_region: str = "ap-guangzhou"

    # OpenRouter (LLM for harmful content analysis)
    openrouter_api_key: str = "REDACTED_OPENROUTER_KEY"
    openrouter_model: str = "google/gemma-2-27b-it"

    # JWT Authentication
    jwt_secret_key: str = "your-secret-key-here-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24  # 24 hours

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
