from sqlmodel import SQLModel, create_engine, Session as DBSession
from sqlalchemy.pool import StaticPool
from backend.config import settings

# Create engine with connection pooling
engine = create_engine(
    settings.database_url,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)


def create_db_and_tables():
    """Create database and tables"""
    SQLModel.metadata.create_all(engine)


def get_session():
    """Get database session"""
    with DBSession(engine) as session:
        yield session
