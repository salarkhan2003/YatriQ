import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import { MapPinned } from "lucide-react";

import "maplibre-gl/dist/maplibre-gl.css";

const ANDHRA_PRADESH_CENTER: [number, number] = [79.7403, 15.9129];

export function BaseMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const styleUrl = import.meta.env.VITE_MAP_STYLE_URL?.trim();

  useEffect(() => {
    if (!styleUrl || !containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: ANDHRA_PRADESH_CENTER,
      zoom: 6.1,
      cooperativeGestures: true,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.AttributionControl({ compact: true }));

    return () => map.remove();
  }, [styleUrl]);

  if (!styleUrl) {
    return (
      <div className="grid min-h-[420px] place-items-center bg-secondary/30 p-8 text-center">
        <div className="max-w-sm">
          <MapPinned className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-4 font-medium">Map style not configured</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Set <code className="rounded bg-muted px-1.5 py-0.5 text-xs">VITE_MAP_STYLE_URL</code>{" "}
            to enable the MapLibre base layer. No transit data is drawn in this build.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-[420px] overflow-hidden lg:min-h-[560px]">
      <div ref={containerRef} className="absolute inset-0" aria-label="Base map of Andhra Pradesh" />
      <div className="pointer-events-none absolute left-4 top-4 z-10 rounded-full border bg-background/90 px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur">
        Base map only · no vehicle data
      </div>
    </div>
  );
}