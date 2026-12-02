from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any, Literal
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _discover_env_file() -> Path | None:
    """Find the nearest .env, allowing a service-level override of the root file."""
    for parent in Path(__file__).resolve().parents:
        candidate = parent / ".env"
        if candidate.is_file():
            return candidate
    return None


def normalize_database_url(raw: str) -> str:
    """Ensure Postgres URLs use the asyncpg dialect and strip unsupported libpq params."""
    url = raw.strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]
    elif url.startswith("postgresql+psycopg://"):
        url = "postgresql+asyncpg://" + url[len("postgresql+psycopg://") :]

    if url.startswith("postgresql+asyncpg://"):
        parsed = urlparse(url)
        netloc = parsed.netloc
        if netloc.count("@") > 1:
            userinfo, hostport = netloc.rsplit("@", 1)
            netloc = f"{userinfo.replace('@', '%40')}@{hostport}"
        query = parse_qs(parsed.query, keep_blank_values=True)
        query.pop("sslmode", None)
        query.pop("ssl", None)
        clean_query = urlencode([(k, v) for k, vals in query.items() for v in vals])
        url = urlunparse(parsed._replace(netloc=netloc, query=clean_query))
    return url


def asyncpg_connect_args(url: str, timeout_seconds: float | None = None) -> dict[str, Any]:
    """Return safe asyncpg connect_args for cloud Postgres providers (Supabase/Render)."""
    if not url.startswith("postgresql+asyncpg://"):
        return {}
    args: dict[str, Any] = {}
    if timeout_seconds is not None:
        args["timeout"] = timeout_seconds
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if host not in ("", "localhost", "127.0.0.1", "::1"):
        args["ssl"] = "require"
    if parsed.port == 6543:
        args["statement_cache_size"] = 0
    return args


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_discover_env_file(),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Yatriq API"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    app_version: str = "0.1.0"
    log_level: str = "INFO"

    api_host: str = "127.0.0.1"
    api_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    database_url: str = "postgresql+asyncpg://yatriq:yatriq@127.0.0.1:5432/yatriq"

    @field_validator("database_url", mode="before")
    @classmethod
    def _clean_db_url(cls, value: str) -> str:
        return normalize_database_url(str(value))
    redis_url: str = "redis://127.0.0.1:6379/0"
    health_check_timeout_seconds: float = Field(default=3.0, gt=0, le=30)

    # --- APSRTC open data (reclaim.city, ODbL 1.0) ---
    # Static GTFS: local path or URL of the feed ZIP; empty disables loading.
    feed_gtfs_path: str = ""
    feed_gtfs_url: str = "https://github.com/reclaimchennai/apsrtc/raw/main/data/apsrtc-gtfs.zip"
    feed_rt_base_url: str = "https://maps.reclaim.city/apsrtc/rt"
    feed_enabled: bool = True
    # Upstream regenerates within ~15 s and sets Cache-Control: max-age=10.
    feed_poll_seconds: float = Field(default=20.0, gt=5, le=600)
    feed_http_timeout_seconds: float = Field(default=20.0, gt=2, le=120)
    feed_stale_after_seconds: float = Field(default=300.0, gt=10, le=3600)
    feed_estimated_speed_kmh: float = Field(default=22.0, gt=1, le=120)
    # When the configured Postgres is unreachable, the transit store falls back
    # to a local SQLite file so development never requires Docker.
    sqlite_fallback_path: str = "var/yatriq-transit.sqlite3"

    @property
    def feed_rt_enabled(self) -> bool:
        return self.feed_enabled and bool(self.feed_rt_base_url)

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/") for origin in self.cors_origins.split(",") if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
