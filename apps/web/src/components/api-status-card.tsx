import { useEffect, useState } from "react";
import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiBaseUrl, fetchReadiness, type ComponentHealth, type ReadinessResponse } from "@/lib/api";
import { cn } from "@/lib/utils";

type ProbeState =
  | { kind: "loading" }
  | { kind: "success"; data: ReadinessResponse }
  | { kind: "error"; message: string };

function StatusDot({ state }: { state: "up" | "down" | "pending" }) {
  return (
    <span
      className={cn(
        "inline-block size-2 rounded-full",
        state === "up" && "bg-success",
        state === "down" && "bg-destructive",
        state === "pending" && "bg-warning",
      )}
      aria-hidden="true"
    />
  );
}

function CheckRow({ label, check }: { label: string; check: ComponentHealth }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="flex items-center gap-2 text-sm">
        <StatusDot state={check.status} />
        {label}
      </span>
      <span className="text-xs text-muted-foreground">
        {check.status === "up"
          ? `${check.latency_ms ?? 0} ms`
          : (check.detail ?? "Unavailable")}
      </span>
    </div>
  );
}

function StaticRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <span className="flex items-center gap-2 text-sm">
        <StatusDot state="pending" />
        {label}
      </span>
      <span className="text-xs font-medium text-muted-foreground">{value}</span>
    </div>
  );
}

export function ApiStatusCard() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ProbeState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      if (active) {
        setState({ kind: "error", message: "API did not respond within 5 seconds." });
      }
    }, 5000);

    setState({ kind: "loading" });
    fetchReadiness(controller.signal)
      .then((data) => {
        if (active) setState({ kind: "success", data });
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        setState({
          kind: "error",
          message: error instanceof Error ? error.message : "API request failed.",
        });
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  const readiness = state.kind === "success" ? state.data : null;
  const overall =
    state.kind === "error"
      ? "Unavailable"
      : state.kind === "loading"
        ? "Checking"
        : readiness?.status === "ready"
          ? "Ready"
          : "Degraded";

  return (
    <Card className="overflow-hidden border-primary/15 bg-card/85 backdrop-blur">
      <CardHeader className="border-b bg-secondary/40 pb-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Runtime readiness
            </p>
            <CardTitle className="mt-1 text-base">Foundation status</CardTitle>
          </div>
          <Badge
            variant={
              overall === "Ready"
                ? "success"
                : overall === "Unavailable"
                  ? "destructive"
                  : "warning"
            }
          >
            {state.kind === "loading" ? (
              <LoaderCircle className="mr-1 size-3 animate-spin" aria-hidden="true" />
            ) : null}
            {overall}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-4">
        {state.kind === "error" ? (
          <div className="mb-3 flex gap-2 rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <p className="font-medium text-foreground">API unreachable</p>
              <p className="mt-0.5">{state.message}</p>
            </div>
          </div>
        ) : null}

        {readiness ? (
          <div className="divide-y">
            <CheckRow label="PostgreSQL" check={readiness.checks.database} />
            <CheckRow label="Redis" check={readiness.checks.redis} />
          </div>
        ) : (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>Checking {apiBaseUrl}…</p>
            <p className="text-xs">
              A degraded result is expected until PostgreSQL/PostGIS and Redis are running.
            </p>
          </div>
        )}

        <div className="mt-3 divide-y border-t">
          <StaticRow label="APSRTC GTFS feed" value="Not connected" />
          <StaticRow label="Vehicle overlay" value="Not implemented" />
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-[11px] text-muted-foreground">
            {readiness
              ? `Checked ${new Date(readiness.timestamp).toLocaleTimeString()}`
              : "Live API health probe"}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAttempt((current) => current + 1)}
            disabled={state.kind === "loading"}
          >
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}