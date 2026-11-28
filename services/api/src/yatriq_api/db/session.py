from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from yatriq_api.core.config import asyncpg_connect_args, get_settings

settings = get_settings()

engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=5,
    connect_args=asyncpg_connect_args(settings.database_url, settings.health_check_timeout_seconds),
)

async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency for request-scoped database sessions."""
    async with async_session_factory() as session:
        yield session


async def dispose_database() -> None:
    await engine.dispose()
