from typer.testing import CliRunner

from yatriq_ingestion.cli import app
from yatriq_ingestion.config import Settings

runner = CliRunner()


def test_status_reports_blank_feeds(monkeypatch) -> None:
    settings = Settings(
        gtfs_static_url="",
        gtfs_rt_vehicle_positions_url="",
        gtfs_rt_trip_updates_url="",
        gtfs_rt_alerts_url="",
    )
    monkeypatch.setattr("yatriq_ingestion.cli.get_settings", lambda: settings)

    result = runner.invoke(app, ["status"])

    assert result.exit_code == 0
    assert "Configured feeds: 0/4" in result.output
    assert "Persistence: not implemented" in result.output
