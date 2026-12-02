import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  BellRing,
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  Route as RouteIcon,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";

import {
  apkDownloadUrl,
  fetchLatestApkRelease,
  type LatestApkRelease,
  releasesPageUrl,
} from "@/lib/api";
import { cn } from "@/lib/utils";

interface HubNode {
  name: string;
  x: number;
  y: number;
  primary?: boolean;
}

const HUB_NODES: HubNode[] = [
  { name: "Kurnool", x: 0.14, y: 0.42 },
  { name: "Anantapur", x: 0.18, y: 0.7 },
  { name: "Tirupati", x: 0.44, y: 0.84, primary: true },
  { name: "Nellore", x: 0.56, y: 0.67 },
  { name: "Guntur", x: 0.51, y: 0.43 },
  { name: "Vijayawada", x: 0.57, y: 0.36, primary: true },
  { name: "Rajahmundry", x: 0.72, y: 0.25 },
  { name: "Visakhapatnam", x: 0.87, y: 0.14, primary: true },
];

const CORRIDOR_PAIRS: Array<[number, number]> = [
  [0, 4],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
  [2, 5],
  [0, 5],
];

export function NetworkMotionCanvas({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDark, setIsDark] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false,
  );

  useEffect(() => {
    const root = document.documentElement;
    const syncTheme = () => setIsDark(root.classList.contains("dark"));
    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palette = isDark
      ? {
          grid: "rgba(244, 244, 245, 0.04)",
          route: "rgba(244, 244, 245, 0.15)",
          routeActive: "rgba(240, 100, 60, 0.38)",
          nodeRing: "rgba(244, 244, 245, 0.42)",
          nodeFill: "#141519",
          accent: "#F0643C",
          label: "rgba(244, 244, 245, 0.68)",
        }
      : {
          grid: "rgba(18, 19, 22, 0.045)",
          route: "rgba(18, 19, 22, 0.12)",
          routeActive: "rgba(217, 78, 40, 0.32)",
          nodeRing: "rgba(18, 19, 22, 0.38)",
          nodeFill: "#FFFFFF",
          accent: "#D94E28",
          label: "rgba(18, 19, 22, 0.62)",
        };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const particles = CORRIDOR_PAIRS.map((pair, idx) => ({
      pair,
      t: (idx * 0.17) % 1,
      speed: 0.0011 + (idx % 3) * 0.00045,
      reverse: idx % 2 === 1,
    }));

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);

      ctx.strokeStyle = palette.grid;
      ctx.lineWidth = 1;
      const step = 48;
      for (let x = 0; x < width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      CORRIDOR_PAIRS.forEach(([aIdx, bIdx], idx) => {
        const a = HUB_NODES[aIdx];
        const b = HUB_NODES[bIdx];
        const ax = a.x * width;
        const ay = a.y * height;
        const bx = b.x * width;
        const by = b.y * height;
        const cx = (ax + bx) * 0.5;
        const cy = (ay + by) * 0.5 - (idx % 2 === 0 ? 22 : -18);

        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(cx, cy, bx, by);
        ctx.strokeStyle = idx % 3 === 0 ? palette.routeActive : palette.route;
        ctx.lineWidth = idx % 3 === 0 ? 1.6 : 1;
        ctx.stroke();
      });

      particles.forEach((p) => {
        if (!reducedMotion) {
          p.t += p.speed;
          if (p.t > 1) p.t = 0;
        }
        const t = p.reverse ? 1 - p.t : p.t;
        const [aIdx, bIdx] = p.pair;
        const pairIndex = CORRIDOR_PAIRS.indexOf(p.pair);
        const a = HUB_NODES[aIdx];
        const b = HUB_NODES[bIdx];
        const ax = a.x * width;
        const ay = a.y * height;
        const bx = b.x * width;
        const by = b.y * height;
        const cx = (ax + bx) * 0.5;
        const cy = (ay + by) * 0.5 - (pairIndex % 2 === 0 ? 22 : -18);

        const inv = 1 - t;
        const px = inv * inv * ax + 2 * inv * t * cx + t * t * bx;
        const py = inv * inv * ay + 2 * inv * t * cy + t * t * by;

        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = palette.accent;
        ctx.fill();
      });

      HUB_NODES.forEach((node) => {
        const nx = node.x * width;
        const ny = node.y * height;

        ctx.beginPath();
        ctx.arc(nx, ny, node.primary ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = palette.nodeFill;
        ctx.fill();
        ctx.lineWidth = node.primary ? 2 : 1.5;
        ctx.strokeStyle = node.primary ? palette.accent : palette.nodeRing;
        ctx.stroke();

        ctx.font = "600 10px 'Inter', system-ui, sans-serif";
        ctx.fillStyle = palette.label;
        ctx.fillText(node.name, nx + 9, ny + 3);
      });

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener("resize", resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn("h-full w-full", className)}
    />
  );
}

interface PreviewSlide {
  id: string;
  tabLabel: string;
  screenTitle: string;
  screenSubtitle: string;
  cards: Array<{
    badge: string;
    title: string;
    subtitle: string;
    meta: string;
    tag: string;
    highlight?: boolean;
  }>;
}

const PREVIEW_SLIDES: PreviewSlide[] = [
  {
    id: "live",
    tabLabel: "Live Board",
    screenTitle: "Vijayawada PNBS",
    screenSubtitle: "Platform departures & service tiers",
    cards: [
      {
        badge: "HIGHLIGHTED TIER",
        title: "Super Luxury",
        subtitle: "AP 16 Z 0418 • To Visakhapatnam",
        meta: "Bay 12 • Departs in 6 min",
        tag: "6 min",
        highlight: true,
      },
      {
        badge: "NON-STOP",
        title: "Non-Stop Express",
        subtitle: "AP 39 U 2210 • To Guntur",
        meta: "Bay 04 • Boarding now",
        tag: "Bay 04",
      },
      {
        badge: "RURAL LINK",
        title: "Pallevelugu",
        subtitle: "AP 07 T 8891 • Via Mangalagiri",
        meta: "Bay 02 • Departs in 14 min",
        tag: "14 min",
      },
    ],
  },
  {
    id: "route",
    tabLabel: "Route Finder",
    screenTitle: "Vijayawada → Tirupati",
    screenSubtitle: "388 km corridor • 18 services listed",
    cards: [
      {
        badge: "FASTEST AC",
        title: "Garuda Plus",
        subtitle: "Multi-axle AC • 6h 40m",
        meta: "Via Ongole, Nellore",
        tag: "6h 40m",
        highlight: true,
      },
      {
        badge: "EXPRESS SLEEPER",
        title: "Vennela Sleeper",
        subtitle: "Overnight • 7h 15m",
        meta: "22:30 Departure",
        tag: "22:30",
      },
      {
        badge: "INTERCITY",
        title: "Ultra Deluxe",
        subtitle: "Pushback 2+2 • 7h 45m",
        meta: "Every 45 min",
        tag: "388 km",
      },
    ],
  },
  {
    id: "saved",
    tabLabel: "Saved Stands",
    screenTitle: "Pinned Stands",
    screenSubtitle: "One-tap departures & local access",
    cards: [
      {
        badge: "HOME STAND",
        title: "Vijayawada PNBS",
        subtitle: "Active bays • Quick departures",
        meta: "Next: Amaravati AC in 9m",
        tag: "26 bays",
        highlight: true,
      },
      {
        badge: "DAILY COMMUTE",
        title: "Guntur NTR Station",
        subtitle: "Metro & Express corridor",
        meta: "Next: Pallevelugu in 4m",
        tag: "12 bays",
      },
      {
        badge: "COASTAL HUB",
        title: "Visakhapatnam RTC",
        subtitle: "Maddilapalem & Dwaraka",
        meta: "Next: Indra AC in 18m",
        tag: "30 bays",
      },
    ],
  },
];

export function InteractivePhoneReel() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % PREVIEW_SLIDES.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused]);

  const active = PREVIEW_SLIDES[activeIndex];

  return (
    <div className="mx-auto w-full max-w-[356px]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Mobile screen preview"
          className="inline-flex min-w-0 flex-1 rounded-xl border border-border bg-card p-1 sm:flex-none"
        >
          {PREVIEW_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              onClick={() => setActiveIndex(idx)}
              className={cn(
                "flex-1 truncate rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors sm:flex-none sm:px-2.5 sm:text-xs",
                idx === activeIndex
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {slide.tabLabel}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "Resume preview loop" : "Pause preview loop"}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
        >
          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="rounded-[2rem] border border-border bg-[#16171B] p-2.5 shadow-xl dark:bg-[#08090B]">
        <div className="overflow-hidden rounded-[1.5rem] border border-border bg-background text-foreground">
          <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2.5">
            <span className="text-[11px] font-semibold tracking-tight text-muted-foreground">
              09:41
            </span>
            <div className="h-1.5 w-14 rounded-full bg-border" aria-hidden="true" />
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#D94E28] dark:text-[#F0643C]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#D94E28] dark:bg-[#F0643C]" />
              Live
            </span>
          </div>

          <div className="border-b border-border px-4 py-3.5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Yatriq Mobile
                </p>
                <h3 className="mt-0.5 font-display text-base font-bold tracking-tight">
                  {active.screenTitle}
                </h3>
                <p className="text-xs text-muted-foreground">{active.screenSubtitle}</p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-[#D94E28] dark:text-[#F0643C]">
                {active.id === "live" && <Navigation className="h-4 w-4" />}
                {active.id === "route" && <RouteIcon className="h-4 w-4" />}
                {active.id === "saved" && <Bookmark className="h-4 w-4" />}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 p-3.5">
            {active.cards.map((card) => (
              <div
                key={card.title}
                className={cn(
                  "rounded-xl border p-3 transition-colors",
                  card.highlight
                    ? "border-[#D94E28]/50 bg-[#D94E28]/[0.05] dark:border-[#F0643C]/45 dark:bg-[#F0643C]/[0.08]"
                    : "border-border bg-card",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={cn(
                        "inline-block rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                        card.highlight
                          ? "bg-[#D94E28] text-white dark:bg-[#F0643C] dark:text-[#0B0C0E]"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {card.badge}
                    </span>
                    <p className="mt-1.5 font-display text-sm font-bold leading-tight text-foreground">
                      {card.title}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
                      {card.subtitle}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-border bg-background px-2 py-1 font-display text-xs font-bold tabular-nums text-foreground">
                    {card.tag}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-1.5 border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3 shrink-0" />
                  <span>{card.meta}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 border-t border-border bg-card px-2 py-2 text-center text-[10px] font-semibold text-muted-foreground">
            <span className={cn(active.id === "live" && "text-[#D94E28] dark:text-[#F0643C]")}>
              Home
            </span>
            <span className={cn(active.id === "route" && "text-[#D94E28] dark:text-[#F0643C]")}>
              Journey
            </span>
            <span className={cn(active.id === "saved" && "text-[#D94E28] dark:text-[#F0643C]")}>
              Saved
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ApkDownloadActionProps {
  label?: string;
  size?: "md" | "lg";
  variant?: "primary" | "outline";
  className?: string;
}

let cachedLatestRelease: LatestApkRelease | null | undefined;

export function ApkDownloadAction({
  label = "Download APK",
  size = "md",
  variant = "primary",
  className,
}: ApkDownloadActionProps) {
  const [open, setOpen] = useState(false);
  const [latestRelease, setLatestRelease] = useState<LatestApkRelease | null>(
    () => cachedLatestRelease ?? null,
  );
  const [checkingRelease, setCheckingRelease] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || cachedLatestRelease !== undefined) return;
    const controller = new AbortController();
    setCheckingRelease(true);
    fetchLatestApkRelease(controller.signal)
      .then((release) => {
        cachedLatestRelease = release;
        setLatestRelease(release);
      })
      .catch(() => {
        // Keep default fallback release URLs when GitHub API is unreachable.
      })
      .finally(() => {
        setCheckingRelease(false);
      });

    return () => controller.abort();
  }, [open]);

  const resolvedVersion = latestRelease?.version || (checkingRelease ? "Checking..." : "Latest");
  const resolvedApkUrl = latestRelease?.downloadUrl || apkDownloadUrl;
  const resolvedReleaseUrl = latestRelease?.releaseUrl || releasesPageUrl;
  const resolvedAssetName = latestRelease?.assetName || "app-release.apk";
  const resolvedPackage = latestRelease?.sizeMb || "Universal";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          size === "lg" ? "px-5 py-3 text-sm" : "px-4 py-2 text-xs",
          variant === "primary"
            ? "bg-[#D94E28] text-white hover:bg-[#C1421F] dark:bg-[#F0643C] dark:text-[#0B0C0E] dark:hover:bg-[#E1552E]"
            : "border border-border bg-card text-foreground hover:bg-muted",
          className,
        )}
      >
        <Download className={size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5"} />
        <span>{label}</span>
        {size === "lg" && <ArrowRight className="h-3.5 w-3.5 opacity-80" />}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="apk-modal-title"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-2xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-muted text-[#D94E28] dark:text-[#F0643C]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                      Android Build
                    </span>
                    <h2 id="apk-modal-title" className="font-display text-lg font-bold">
                      Download Yatriq APK
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close download modal"
                  className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-border bg-background p-3 text-center">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Version
                  </p>
                  <p className="mt-0.5 truncate font-display text-sm font-bold">
                    {resolvedVersion}
                  </p>
                </div>
                <div className="border-x border-border">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Platform
                  </p>
                  <p className="mt-0.5 font-display text-sm font-bold">Android 8+</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Package
                  </p>
                  <p className="mt-0.5 font-display text-sm font-bold">{resolvedPackage}</p>
                </div>
              </div>

              <ol className="mt-5 space-y-2.5 text-xs text-muted-foreground">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D94E28] dark:text-[#F0643C]" />
                  <span>
                    Download{" "}
                    <code className="font-semibold text-foreground">{resolvedAssetName}</code>{" "}
                    from the latest GitHub release.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#D94E28] dark:text-[#F0643C]" />
                  <span>
                    Tap the file on your phone and allow installs from your browser when prompted.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D94E28] dark:text-[#F0643C]" />
                  <span>
                    Built for everyday Android phones with no account sign-in required.
                  </span>
                </li>
              </ol>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <a
                  href={resolvedApkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#D94E28] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C1421F] dark:bg-[#F0643C] dark:text-[#0B0C0E] dark:hover:bg-[#E1552E]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Direct APK</span>
                </a>

                <a
                  href={resolvedReleaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <span>All Releases</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

interface CorridorChipProps {
  code: string;
  route: string;
  tier: string;
  detail: string;
}

export function CorridorChip({ code, route, tier, detail }: CorridorChipProps) {
  return (
    <div className="flex min-w-[238px] shrink-0 items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 sm:min-w-[270px] sm:gap-4 sm:px-4 sm:py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
            {code}
          </span>
          <span className="text-[11px] font-semibold text-[#D94E28] dark:text-[#F0643C]">
            {tier}
          </span>
        </div>
        <p className="mt-1 flex items-center gap-1.5 truncate font-display text-sm font-bold text-foreground">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{route}</span>
        </p>
      </div>
      <span className="shrink-0 rounded-lg border border-border bg-background px-2 py-1 font-display text-xs font-bold tabular-nums text-foreground sm:px-2.5">
        {detail}
      </span>
    </div>
  );
}

interface CapabilityItem {
  id: "radar" | "boards" | "journey" | "fares" | "alerts";
  label: string;
  headline: string;
  summary: string;
}

const CAPABILITIES: CapabilityItem[] = [
  {
    id: "radar",
    label: "Live Bus Radar",
    headline: "Moving buses & route maps in one view",
    summary:
      "Follow active buses along highway corridors with live heading, speed indicators, and smooth map navigation built for everyday Android phones.",
  },
  {
    id: "boards",
    label: "Service Tiers",
    headline: "Bus category ahead of fleet number",
    summary:
      "Stand boards spotlight Pallevelugu, Non-Stop Express, Super Luxury, Indra AC, and Garuda Plus cleanly at the top while tucking registration numbers underneath.",
  },
  {
    id: "journey",
    label: "Journey Finder",
    headline: "Direct & via-stand corridor matching",
    summary:
      "Pair origin and destination towns across co-located bus stands, reverse direction in one tap, and browse active route timelines stop by stop.",
  },
  {
    id: "fares",
    label: "Estimated Fares",
    headline: "Approximate route fare ranges by category",
    summary:
      "See calculated distance-based fare estimates for each bus tier while comparing routes—so you know what to expect before reaching the stand.",
  },
  {
    id: "alerts",
    label: "Reminders & Pins",
    headline: "One-tap arrival bells & saved stops",
    summary:
      "Pin daily bus stands for instant departure access and schedule local boarding reminders directly from any upcoming arrival.",
  },
];

export function AppCapabilityShowcase() {
  const [selected, setSelected] = useState<CapabilityItem["id"]>("radar");
  const [swapped, setSwapped] = useState(false);
  const [reminderOn, setReminderOn] = useState(true);

  const active = CAPABILITIES.find((item) => item.id === selected) ?? CAPABILITIES[0];

  return (
    <div className="grid items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
      {/* Selector Rail (horizontal pills on mobile, editorial stack on desktop) */}
      <div className="lg:col-span-5">
        <div
          role="tablist"
          aria-label="Yatriq mobile capabilities"
          className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-2.5 lg:overflow-visible lg:pb-0"
        >
          {CAPABILITIES.map((item) => {
            const isActive = item.id === selected;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelected(item.id)}
                className={cn(
                  "shrink-0 rounded-xl border px-3.5 py-2.5 text-left transition-colors lg:w-full lg:px-4 lg:py-3",
                  isActive
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-xs font-bold tracking-tight sm:text-sm">
                    {item.label}
                  </span>
                  <span
                    className={cn(
                      "hidden h-2 w-2 rounded-full lg:inline-block",
                      isActive ? "bg-[#D94E28] dark:bg-[#F0643C]" : "bg-border",
                    )}
                  />
                </div>
                <p
                  className={cn(
                    "mt-0.5 hidden text-xs leading-relaxed lg:block",
                    isActive ? "text-background/75" : "text-muted-foreground",
                  )}
                >
                  {item.headline}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Feature Stage */}
      <div className="lg:col-span-7">
        <div className="flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-5 sm:p-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#D94E28] dark:text-[#F0643C]">
                <Radio className="h-3 w-3" />
                <span>{active.label}</span>
              </span>
            </div>

            <h3 className="mt-4 font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {active.headline}
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              {active.summary}
            </p>
          </div>

          {/* Visual Micro-Widget per Capability */}
          <div className="mt-6 rounded-xl border border-border bg-background p-4 sm:p-5">
            {selected === "radar" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Active Route · NH16
                    </p>
                    <p className="mt-0.5 font-display text-base font-bold text-foreground">
                      Garuda Plus · Vijayawada → Vizag
                    </p>
                  </div>
                  <span className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-xs font-bold text-[#D94E28] dark:text-[#F0643C]">
                    58 km/h NE
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                    <span>Eluru Bypass</span>
                    <span className="font-semibold text-foreground">Next: Tadepalligudem</span>
                    <span>Anakapalle</span>
                  </div>
                  <div className="relative h-2 w-full rounded-full bg-muted">
                    <div className="h-full w-[58%] rounded-full bg-[#D94E28] dark:bg-[#F0643C]" />
                    <span
                      aria-hidden="true"
                      className="absolute left-[58%] top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
                    />
                  </div>
                </div>
              </div>
            )}

            {selected === "boards" && (
              <div className="space-y-2.5">
                {[
                  { tier: "Pallevelugu", code: "AP 07 Z 1942", via: "Via Tenali", eta: "4m" },
                  { tier: "Non-Stop Express", code: "AP 16 T 4410", via: "Direct NH16", eta: "11m" },
                  { tier: "Super Luxury", code: "AP 39 U 8805", via: "Bay 14 · AC Pushback", eta: "19m" },
                ].map((bus) => (
                  <div
                    key={bus.code}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-foreground">{bus.tier}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {bus.code} · {bus.via}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-muted px-2 py-1 font-mono text-xs font-bold text-foreground">
                      {bus.eta}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {selected === "journey" && (
              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex-1 rounded-lg border border-border bg-card px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      From
                    </p>
                    <p className="font-display text-sm font-bold text-foreground">
                      {swapped ? "Visakhapatnam" : "Vijayawada"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSwapped((prev) => !prev)}
                    aria-label="Swap origin and destination"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center self-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>

                  <div className="flex-1 rounded-lg border border-border bg-card px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      To
                    </p>
                    <p className="font-display text-sm font-bold text-foreground">
                      {swapped ? "Vijayawada" : "Visakhapatnam"}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Matches direct routes and nearby co-located stands along the corridor. Tap the
                  swap icon to reverse direction.
                </p>
              </div>
            )}

            {selected === "fares" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    { tier: "Express", est: "~₹290" },
                    { tier: "Super Luxury", est: "~₹540" },
                    { tier: "Garuda Plus", est: "~₹890" },
                  ].map((item) => (
                    <div
                      key={item.tier}
                      className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5 sm:block"
                    >
                      <p className="text-xs font-semibold text-muted-foreground">{item.tier}</p>
                      <p className="font-display text-base font-bold tabular-nums text-foreground sm:mt-0.5">
                        {item.est}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="rounded-lg border border-border bg-card px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">Estimate Notice:</strong> App fares are
                  calculated approximately from route distance and service category guidelines—they
                  are not issued by APSRTC.
                </p>
              </div>
            )}

            {selected === "alerts" && (
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-[#D94E28] dark:text-[#F0643C]">
                    <BellRing className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-foreground">
                      Vijayawada PNBS · Bay 12 Reminder
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {reminderOn
                        ? "Alert scheduled 10 min before scheduled arrival."
                        : "Reminder paused — tap to schedule locally."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReminderOn((prev) => !prev)}
                  className={cn(
                    "shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                    reminderOn
                      ? "border-[#D94E28] bg-[#D94E28] text-white dark:border-[#F0643C] dark:bg-[#F0643C] dark:text-[#0B0C0E]"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {reminderOn ? "Reminder Active" : "Notify Me"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
