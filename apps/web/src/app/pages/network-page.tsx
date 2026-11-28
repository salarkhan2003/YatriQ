import { CircleSlash2, Database, Radio } from "lucide-react";

import { BaseMap } from "@/components/base-map";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePageTitle } from "@/hooks/use-page-title";

const trackingRows = [
  { label: "Official GTFS static feed", value: "Not configured" },
  { label: "GTFS-Realtime vehicle feed", value: "Not connected" },
  { label: "Vehicle position layer", value: "Not implemented" },
  { label: "Route shape layer", value: "Not implemented" },
] as const;

export function NetworkPage() {
  usePageTitle("Network map");

  return (
    <div className="container py-12 lg:py-16">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
            Network
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Network map
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            The base map proves the MapLibre integration. It intentionally shows no APSRTC
            vehicles or routes because no official live feed is connected.
          </p>
        </div>
        <Badge variant="warning" className="w-fit gap-2 px-3 py-1">
          <CircleSlash2 className="size-3" aria-hidden="true" />
          Tracking not live
        </Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="overflow-hidden">
          <CardHeader className="border-b">
            <CardTitle className="text-base">Andhra Pradesh · base layer</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <BaseMap />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Radio className="size-4 text-primary" aria-hidden="true" />
                Integration status
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y pt-0">
              {trackingRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 py-3">
                  <span className="text-sm text-muted-foreground">{row.label}</span>
                  <span className="text-right text-xs font-medium">{row.value}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="border-dashed bg-secondary/30">
            <CardContent className="p-5">
              <Database className="size-5 text-primary" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium">Planned data path</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Official GTFS static feed → PostGIS. Official GTFS-Realtime positions →
                Redis/PostGIS → FastAPI → map. The vehicle overlay will be added only after
                that pipeline is implemented and verified.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}