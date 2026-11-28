# Yatriq ingestion

Inspection tooling for GTFS static archives and GTFS-Realtime protobuf files.
This scaffold does not download feeds, write to PostgreSQL, or persist real-time
positions yet. Scheduled ingestion is a separate milestone.

Commands:

```powershell
uv run yatriq-ingestion status
uv run yatriq-ingestion validate-static path/to/gtfs.zip
uv run yatriq-ingestion inspect-realtime path/to/feed.pb
```

`status` is read-only and reports which feed environment variables are configured.
Blank URLs are expected until official APSRTC feed access is available; no test
or sample transit data is shipped with the repository.