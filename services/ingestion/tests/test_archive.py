import io
import zipfile
from pathlib import Path

import pytest

from yatriq_ingestion.archive import (
    REQUIRED_GTFS_FILES,
    GtfsArchiveError,
    inspect_gtfs_archive,
    inspect_gtfs_archive_bytes,
)


def make_archive(files: set[str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name in files:
            archive.writestr(name, "")
    return buffer.getvalue()


def test_valid_archive_reports_required_files() -> None:
    info = inspect_gtfs_archive_bytes(make_archive(set(REQUIRED_GTFS_FILES)))

    assert info.valid is True
    assert info.missing_required == ()
    assert set(info.files) == REQUIRED_GTFS_FILES


def test_missing_required_files_are_reported() -> None:
    info = inspect_gtfs_archive_bytes(make_archive({"agency.txt", "stops.txt"}))

    assert info.valid is False
    assert "routes.txt" in info.missing_required
    assert "stop_times.txt" in info.missing_required


def test_non_zip_file_is_rejected() -> None:
    with pytest.raises(GtfsArchiveError, match="Not a readable ZIP"):
        inspect_gtfs_archive_bytes(b"not a zip")


def test_missing_archive_path_is_rejected() -> None:
    with pytest.raises(GtfsArchiveError, match="Archive not found"):
        inspect_gtfs_archive(Path("does-not-exist.zip"))
