from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO

REQUIRED_GTFS_FILES = frozenset(
    {
        "agency.txt",
        "stops.txt",
        "routes.txt",
        "trips.txt",
        "stop_times.txt",
    }
)


class GtfsArchiveError(ValueError):
    """Raised when an archive cannot be read as a GTFS static feed."""


@dataclass(frozen=True)
class GtfsArchiveInfo:
    source: str
    files: tuple[str, ...]
    missing_required: tuple[str, ...]

    @property
    def valid(self) -> bool:
        return not self.missing_required


def _inspect_zip(fileobj: BinaryIO, source: str) -> GtfsArchiveInfo:
    if not zipfile.is_zipfile(fileobj):
        raise GtfsArchiveError(f"Not a readable ZIP archive: {source}")

    fileobj.seek(0)
    with zipfile.ZipFile(fileobj) as archive:
        files = tuple(sorted(entry.filename for entry in archive.infolist() if not entry.is_dir()))

    missing = tuple(sorted(REQUIRED_GTFS_FILES.difference(files)))
    return GtfsArchiveInfo(source=source, files=files, missing_required=missing)


def inspect_gtfs_archive(path: Path) -> GtfsArchiveInfo:
    if not path.is_file():
        raise GtfsArchiveError(f"Archive not found: {path}")

    with path.open("rb") as fileobj:
        return _inspect_zip(fileobj, str(path))


def inspect_gtfs_archive_bytes(payload: bytes, *, source: str = "<memory>") -> GtfsArchiveInfo:
    """Validate an in-memory archive, useful for uploaded or downloaded payloads."""
    return _inspect_zip(io.BytesIO(payload), source)
