"""Database connection pool and session management for async PostgreSQL + pgvector."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncGenerator, Optional

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from .models import Base
from ..config import settings


# Global engine and session factory (initialized on startup)
_engine = None
_session_factory: Optional[async_sessionmaker[AsyncSession]] = None


def get_database_url() -> str:
    """Build async PostgreSQL URL from settings."""
    # Support both postgres:// and postgresql:// formats
    url = settings.database_url
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+asyncpg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
    elif not url.startswith("postgresql+asyncpg://"):
        # Assume it's already in correct format or will fail clearly
        pass
    return url


def init_db() -> None:
    """Initialize the async engine and session factory."""
    global _engine, _session_factory

    if _engine is not None:
        return

    database_url = get_database_url()

    # Use NullPool for serverless (Vercel) or small connection pool for persistent
    pool_class = NullPool if settings.is_serverless else None

    _engine = create_async_engine(
        database_url,
        echo=settings.database_echo,
        poolclass=pool_class,
        pool_pre_ping=True,
        connect_args={
            "server_settings": {
                "application_name": "cartpulse-ai",
                "timezone": "UTC",
            },
            "command_timeout": 60,
        } if not pool_class else {"server_settings": {"application_name": "cartpulse-ai", "timezone": "UTC"}},
    )

    _session_factory = async_sessionmaker(
        _engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


async def close_db() -> None:
    """Close the database engine."""
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _session_factory = None


@asynccontextmanager
async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Get a database session (use as async context manager)."""
    if _session_factory is None:
        init_db()

    async with _session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def create_tables() -> None:
    """Create all tables (use for development / testing)."""
    if _engine is None:
        init_db()

    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def drop_tables() -> None:
    """Drop all tables (use for testing)."""
    if _engine is None:
        init_db()

    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


# Dependency for FastAPI
async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency for database session."""
    async with get_session() as session:
        yield session