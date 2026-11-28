from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

REPOSITORY_ROOT = Path(__file__).resolve().parents[4]


def _discover_env_file() -> Path | None:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / ".env"
        if candidate.is_file():
            return candidate
    return None


@dataclass(frozen=True)
class FeedSource:
    key: str
    label: str
    url: str | None

    @property
    def configured(self) -> bool:
        return bool(self.url)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_discover_env_file(),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    gtfs_static_url: str = ""
    gtfs_rt_vehicle_positions_url: str = ""
    gtfs_rt_trip_updates_url: str = ""
    gtfs_rt_alerts_url: str = ""
    gtfs_storage_dir: Path = Path("var/gtfs")
    gtfs_http_timeout_seconds: float = Field(default=30.0, gt=0, le=300)

    @property
    def storage_path(self) -> Path:
        if self.gtfs_storage_dir.is_absolute():
            return self.gtfs_storage_dir
        return REPOSITORY_ROOT / self.gtfs_storage_dir

    @property
    def feed_sources(self) -> tuple[FeedSource, ...]:
        return (
            FeedSource("gtfs-static", "GTFS static", self.gtfs_static_url.strip() or None),
            FeedSource(
                "vehicle-positions",
                "GTFS-RT vehicle positions",
                self.gtfs_rt_vehicle_positions_url.strip() or None,
            ),
            FeedSource(
                "trip-updates",
                "GTFS-RT trip updates",
                self.gtfs_rt_trip_updates_url.strip() or None,
            ),
            FeedSource("alerts", "GTFS-RT alerts", self.gtfs_rt_alerts_url.strip() or None),
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
