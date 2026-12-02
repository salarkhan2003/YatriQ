import { Check, CircleDashed, ExternalLink } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";
import { apiBaseUrl } from "@/lib/api";

const included = [
  "Android app (Expo SDK 54 + MapLibre GL) with live bus tracking & arrival reminders",
  "APSRTC open-data GTFS static & GTFS-Realtime feed integration (reclaim.city, ODbL 1.0)",
  "14-tier APSRTC fare calculator with distance slabs, Stree Shakti eligibility & Ghat rules",
  "Smart journey planner with co-located bus stand matching across 5,095+ routes",
  "FastAPI backend with PostgreSQL/PostGIS & SQLite fallback + Redis caching",
  "Yatriq web app with Light/Dark theme, fare overview & direct APK download",
] as const;

const notes = [
  "Fares are estimated from published APSRTC per-km tariffs & road distances (no live booking API)",
  "Arrival predictions use upstream GTFS-RT updates; fallback estimates are clearly labelled",
  "Service alerts are not published by the current upstream feed and are reported honestly",
  "Yatriq is an informational aid and does not issue tickets or guarantee seat availability",
] as const;

const stack = [
  ["Mobile", "React Native 0.81, Expo SDK 54, TypeScript, MapLibre GL Native, Zustand"],
  ["Web", "React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, HTML5 Canvas"],
  ["API", "Python 3.12+, FastAPI, Pydantic Settings, async SQLAlchemy, Alembic"],
  ["Data", "PostgreSQL + PostGIS (canonical), Redis (cache), SQLite fallback"],
  ["Transit", "GTFS Static (5,095 routes, 11,156 stops) + GTFS-Realtime protobuf"],
] as const;

export function AboutPage() {
  usePageTitle("About Yatriq");

  return (
    <div className="container max-w-5xl py-12 lg:py-16">
      <div className="max-w-3xl">
        <Badge variant="outline">Overview</Badge>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          About Yatriq
        </h1>
        <p className="mt-4 text-base leading-7 text-muted-foreground">
          Yatriq brings live APSRTC bus tracking, stop arrival boards, journey planning, and
          transparent fare estimates across Andhra Pradesh into one fast, open-data powered
          Android and web platform.
        </p>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Check className="size-4 text-success" aria-hidden="true" />
              What is included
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
              <CircleDashed className="size-4 text-warning" aria-hidden="true" />
              Honesty &amp; data notes
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {notes.map((item) => (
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
