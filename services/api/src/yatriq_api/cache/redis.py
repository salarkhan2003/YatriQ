from redis.asyncio import Redis

from yatriq_api.core.config import get_settings

settings = get_settings()
_client: Redis | None = None


def get_redis() -> Redis:
    """Return a lazily created Redis client shared by the process."""
    global _client
    if _client is None:
        _client = Redis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=settings.health_check_timeout_seconds,
            socket_timeout=settings.health_check_timeout_seconds,
        )
    return _client


async def close_redis() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
