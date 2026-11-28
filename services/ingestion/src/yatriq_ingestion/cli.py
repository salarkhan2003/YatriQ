from __future__ import annotations

from pathlib import Path

import typer

from yatriq_ingestion.archive import GtfsArchiveError, inspect_gtfs_archive
from yatriq_ingestion.config import get_settings
from yatriq_ingestion.realtime import RealtimeFeedError, inspect_realtime_feed

app = typer.Typer(
    add_completion=False,
    no_args_is_help=True,
    help="Inspect GTFS and GTFS-Realtime feeds. No data is persisted.",
)


@app.command()
def status() -> None:
    """Show configured feed slots and the ingestion storage path."""
    settings = get_settings()

    typer.echo("Yatriq ingestion service")
    typer.echo("=======================")
    typer.echo(f"Storage path: {settings.storage_path}")
    typer.echo("Feed configuration:")
    for source in settings.feed_sources:
        state = "configured" if source.configured else "not configured"
        typer.echo(f"  - {source.label}: {state}")

    configured_count = sum(source.configured for source in settings.feed_sources)
    typer.echo(f"Configured feeds: {configured_count}/{len(settings.feed_sources)}")
    typer.echo("Persistence: not implemented (inspection commands only)")


@app.command("validate-static")
def validate_static(
    archive: Path = typer.Argument(
        ...,
        exists=True,
        dir_okay=False,
        readable=True,
        help="Path to a GTFS static ZIP archive.",
    ),
) -> None:
    """Validate the required file structure of a local GTFS static archive."""
    try:
        info = inspect_gtfs_archive(archive)
    except GtfsArchiveError as exc:
        typer.echo(f"Invalid GTFS archive: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    typer.echo(f"Archive: {info.source}")
    typer.echo(f"Files: {len(info.files)}")
    if info.missing_required:
        typer.echo("Missing required files:", err=True)
        for name in info.missing_required:
            typer.echo(f"  - {name}", err=True)
        raise typer.Exit(code=1)

    typer.echo("Required GTFS files: present")


@app.command("inspect-realtime")
def inspect_realtime(
    payload: Path = typer.Argument(
        ...,
        exists=True,
        dir_okay=False,
        readable=True,
        help="Path to a local GTFS-Realtime protobuf payload.",
    ),
) -> None:
    """Decode a local GTFS-Realtime payload and print summary counts."""
    try:
        summary = inspect_realtime_feed(payload.read_bytes())
    except (OSError, RealtimeFeedError) as exc:
        typer.echo(f"Invalid GTFS-Realtime payload: {exc}", err=True)
        raise typer.Exit(code=1) from exc

    typer.echo(f"Feed version: {summary.feed_version}")
    typer.echo(f"Incrementality: {summary.incrementality}")
    typer.echo(f"Header timestamp: {summary.header_timestamp or 'not set'}")
    typer.echo(f"Entities: {summary.entity_count}")
    typer.echo(f"  Vehicle positions: {summary.vehicle_count}")
    typer.echo(f"  Trip updates: {summary.trip_update_count}")
    typer.echo(f"  Alerts: {summary.alert_count}")
