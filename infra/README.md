# Infrastructure

Local development does **not** require Docker. Install and run PostgreSQL/PostGIS
and Redis directly on the host, as described in the root README.

`compose.yml` is an optional alternative for contributors who already use Docker.
It starts only the backing services; the web and API processes still run on the host.

```powershell
docker compose -f infra/compose.yml up -d
docker compose -f infra/compose.yml ps
docker compose -f infra/compose.yml down
```

The compose credentials are development-only defaults from `.env`. Replace them
for any shared or deployed environment. Application container images, production
orchestration, backups, and TLS termination are intentionally out of scope for this
foundation milestone.