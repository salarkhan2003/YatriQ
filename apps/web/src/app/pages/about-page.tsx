import { Check, CircleDashed, ExternalLink } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";
import { apiBaseUrl } from "@/lib/api";

const included = [
  "Responsive React/Vite web shell with Tailwind CSS and shadcn/ui primitives",
  "FastAPI service with liveness and dependency-aware readiness endpoints",
  "Typed environment configuration shared from the repository root",
  "PostGIS-ready Alembic migration and async SQLAlchemy session foundation",
  "GTFS archive and GTFS-Realtime protobuf inspection commands",
  "Optional Docker Compose definition for PostgreSQL/PostGIS and Redis",
] as const;

const notIncluded = [
  "APSRTC GTFS/GTFS-Realtime feeds, credentials, or usage agreements",
  "Live vehicle tracking, route discovery results, or ETAs",
  "GTFS database loaders, real-time persistence, or scheduled ingestion",
  "Authentication, accounts, fares, ticketing, notifications, or admin tools",
  "A React Native/Expo client in this scaffold",
] as const;

const stack = [
  ["Web", "React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui"],
  ["Map", "MapLibre GL JS (base layer only)"],
  ["API", "Python, FastAPI, Pydantic Settings, SQLAlchemy async"],
  ["Data", "PostgreSQL + PostGIS, Redis"],
  ["Ingestion", "Python, GTFS archive validation, GTFS-Realtime protobuf decoding"],
] as const;

export function AboutPage() {
  usePageTitle("About the foundation");

  return (
    <div className="container max-w-5xl py-12 lg:py-16">
      <div className="max-w-3xl">
        <Badge variant="outline">Scope</Badge>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          About this foundation
        </h1>
        <p className="mt-4 text-base leading-7 text-muted-foreground">
          This repository establishes the architecture, tooling, and honest status reporting
          for Yatriq. It is a web-first scaffold; the transit features themselves arrive only
          after official APSRTC data access is in place.
        </p>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Check className="size-4 text-success" aria-hidden="true" />
              Included now
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {included.map((item) => (
              <p key={item} className="flex gap-2 text-sm leading-6 text-muted-foreground">
                <Check className="mt-1 size-3 shrink-0 text-success" aria-hidden="true" />
                {item}
              </p>
            ))}
          </CardContent>
        </Card>

        <Card className="border-warning/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CircleDashed className="size-4 text-warning-foreground" aria-hidden="true" />
              Explicitly not included
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {notIncluded.map((item) => (
              <p key={item} className="flex gap-2 text-sm leading-6 text-muted-foreground">
                <CircleDashed
                  className="mt-1 size-3 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                {item}
              </p>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Stack</CardTitle>
        </CardHeader>
        <CardContent className="divide-y pt-0">
          {stack.map(([area, detail]) => (
            <div key={area} className="grid gap-1 py-3 sm:grid-cols-[120px_1fr]">
              <span className="text-sm font-medium">{area}</span>
              <span className="text-sm text-muted-foreground">{detail}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-secondary/30 p-5 text-sm">
        <p className="text-muted-foreground">
          Setup and architecture details live in the repository README and <code>docs/</code>.
        </p>
        <a
          href={`${apiBaseUrl}/health/ready`}
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          target="_blank"
          rel="noreferrer"
        >
          Inspect API health
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}