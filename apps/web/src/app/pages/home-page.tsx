import { ArrowRight, Database, Map, Radio, Server } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiStatusCard } from "@/components/api-status-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";

const foundationItems = [
  {
    icon: Server,
    title: "Web shell",
    detail: "React, TypeScript, Vite, Tailwind CSS, shadcn/ui, and client-side routing.",
  },
  {
    icon: Database,
    title: "API foundation",
    detail: "FastAPI liveness/readiness endpoints, typed settings, and PostGIS-aware migrations.",
  },
  {
    icon: Radio,
    title: "Ingestion seams",
    detail: "GTFS archive and GTFS-Realtime inspection tools. Persistence is not wired yet.",
  },
  {
    icon: Map,
    title: "Map shell",
    detail: "A MapLibre base map with no APSRTC vehicles, routes, or simulated positions.",
  },
] as const;

export function HomePage() {
  usePageTitle("Transit intelligence for Andhra Pradesh");

  return (
    <div className="pb-20">
      <section className="border-b border-border/70">
        <div className="container grid gap-12 py-16 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:py-24">
          <div>
            <Badge variant="secondary" className="mb-5 gap-2 px-3 py-1">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              Web foundation · v0.1
            </Badge>
            <h1 className="text-balance text-4xl font-semibold tracking-[-0.04em] sm:text-5xl lg:text-6xl">
              Transit intelligence for Andhra Pradesh, built on real feeds.
            </h1>
            <p className="mt-6 max-w-2xl text-balance text-base leading-7 text-muted-foreground sm:text-lg">
              Yatriq is a foundation for discovering APSRTC bus services and, once an official
              GTFS-Realtime feed is provisioned, tracking vehicles. This build does not contain
              live or simulated bus positions.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/network">
                  Open network map
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/about">Review the scope</Link>
              </Button>
            </div>
          </div>
          <ApiStatusCard />
        </div>
      </section>

      <section className="container py-16">
        <div className="mb-8 max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
            What is wired
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            A clean foundation, deliberately without invented data.
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {foundationItems.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="bg-card/75">
                <CardHeader>
                  <span className="mb-3 grid size-9 place-items-center rounded-lg bg-secondary text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-6 text-muted-foreground">{item.detail}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="container">
        <Card className="border-warning/30 bg-warning/10">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-3xl">
              <p className="font-medium">No transit data is bundled or fabricated</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                APSRTC GTFS and GTFS-Realtime endpoints are intentionally blank until official
                access and usage terms are available. The map has no vehicle markers, and the
                API reports database/cache readiness honestly.
              </p>
            </div>
            <Button asChild variant="outline" className="shrink-0">
              <Link to="/about">See current limitations</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}