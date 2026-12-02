import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  Bus,
  Compass,
  IndianRupee,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import {
  ApkDownloadAction,
  CorridorChip,
  InteractivePhoneReel,
  NetworkMotionCanvas,
} from "@/components/launch-showcase";
import { CountUp, ParallaxBox, Reveal } from "@/components/scroll-effects";
import { usePageTitle } from "@/hooks/use-page-title";

const SERVICE_TIERS = [
  "Pallevelugu",
  "Express",
  "Non-Stop Express",
  "Ultra Deluxe",
  "Super Luxury",
  "Indra AC",
  "Garuda Plus",
  "Amaravati",
  "Vennela Sleeper",
  "Saptagiri",
  "Metro Express",
  "Metro Luxury AC",
  "Night Rider",
  "City Ordinary",
];

const CORRIDOR_CARDS = [
  { code: "NH16", route: "Vijayawada → Visakhapatnam", tier: "Super Luxury", fare: "₹540" },
  { code: "NH16", route: "Tirupati → Vijayawada", tier: "Garuda Plus", fare: "₹890" },
  { code: "NH65", route: "Guntur → Hyderabad", tier: "Amaravati AC", fare: "₹680" },
  { code: "NH216", route: "Rajahmundry → Kakinada", tier: "Non-Stop Express", fare: "₹95" },
  { code: "NH44", route: "Kurnool → Anantapur", tier: "Ultra Deluxe", fare: "₹260" },
  { code: "NH16", route: "Nellore → Tirupati", tier: "Pallevelugu", fare: "₹145" },
];

const HIGHLIGHTS = [
  {
    icon: Bus,
    title: "Service tier comes first",
    body: "See Pallevelugu, Super Luxury, Indra AC, or Garuda Plus front and center—not buried behind fleet registration codes.",
  },
  {
    icon: IndianRupee,
    title: "Upfront fares & route notes",
    body: "Ticket estimates and stop-by-stop route remarks appear cleanly at eye level on every board card and journey result.",
  },
  {
    icon: Bookmark,
    title: "Instant offline stand index",
    body: "Pin your daily bus stands and routes once. Jump right back to platform departures without endless loading spinners.",
  },
];

export function HomePage() {
  usePageTitle("Yatriq — APSRTC Live Bus Tracking & Fares");

  return (
    <div className="overflow-x-hidden">
      {/* Hero Section */}
      <section className="relative border-b border-border bg-background">
        <div className="pointer-events-none absolute inset-0 opacity-75">
          <NetworkMotionCanvas />
          <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/70 to-background" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Reveal>
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground">
                  <span className="h-2 w-2 rounded-full bg-[#D94E28] dark:bg-[#F0643C]" />
                  <span>APSRTC Android Companion • Direct Release</span>
                </div>
              </Reveal>

              <Reveal delayMs={60}>
                <h1 className="mt-5 font-display text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]">
                  Every APSRTC bus, fare, and stand clearly in your pocket.
                </h1>
              </Reveal>

              <Reveal delayMs={120}>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                  Built for real daily commuters across Andhra Pradesh. Highlighted bus tiers,
                  readable ticket fares, clean corridor filtering, and saved bus stands that work
                  reliably on any Android phone.
                </p>
              </Reveal>

              <Reveal delayMs={180}>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <ApkDownloadAction label="Download Android APK" size="lg" />
                  <a
                    href="#fares"
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    <span>View Bus Tiers &amp; Fares</span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </a>
                </div>
              </Reveal>

              {/* Key Metrics Bar */}
              <Reveal delayMs={240}>
                <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="font-display text-2xl font-bold tabular-nums text-foreground">
                      <CountUp target={14} />
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                      Bus Service Tiers
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="font-display text-2xl font-bold tabular-nums text-foreground">
                      <CountUp target={26} />
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                      District Transit Hubs
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="font-display text-2xl font-bold tabular-nums text-foreground">
                      <CountUp target={100} suffix="%" />
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                      Stand Data Indexed
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="font-display text-2xl font-bold tabular-nums text-foreground">
                      0
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                      Account Sign-Up Walls
                    </p>
                  </div>
                </div>
              </Reveal>
            </div>

            <div className="lg:col-span-5">
              <ParallaxBox speed={-0.08}>
                <Reveal delayMs={120}>
                  <InteractivePhoneReel />
                </Reveal>
              </ParallaxBox>
            </div>
          </div>
        </div>
      </section>

      {/* Dual Marquee: Tiers + Popular Corridors */}
      <section id="fares" className="border-b border-border bg-card/40 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D94E28] dark:text-[#F0643C]">
                  Fleet &amp; Fare Coverage
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  All 14 APSRTC service categories, front and center.
                </h2>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground sm:text-sm">
                From rural Pallevelugu stops to overnight Amaravati and Garuda Plus corridors,
                every category stands out at a glance.
              </p>
            </div>
          </Reveal>
        </div>

        {/* Row 1: Bus Tiers */}
        <div className="mt-8 overflow-hidden">
          <div className="animate-marquee flex w-max gap-3 px-4">
            {[...SERVICE_TIERS, ...SERVICE_TIERS].map((tier, idx) => (
              <span
                key={`${tier}-${idx}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#D94E28] dark:bg-[#F0643C]" />
                {tier}
              </span>
            ))}
          </div>
        </div>

        {/* Row 2: Popular Corridors */}
        <div className="mt-3.5 overflow-hidden">
          <div className="animate-marquee-reverse flex w-max gap-3 px-4">
            {[...CORRIDOR_CARDS, ...CORRIDOR_CARDS].map((card, idx) => (
              <CorridorChip
                key={`${card.route}-${idx}`}
                code={card.code}
                route={card.route}
                tier={card.tier}
                fare={card.fare}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Architectural 3-Column Feature Grid */}
      <section className="border-b border-border bg-background py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D94E28] dark:text-[#F0643C]">
                Designed For Speed
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Clean typography on sunny platforms and late-night stands.
              </h2>
            </div>
          </Reveal>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {HIGHLIGHTS.map((item, index) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delayMs={index * 70}>
                  <article className="flex h-full flex-col rounded-2xl border border-border bg-card p-6 transition-colors hover:border-foreground/25">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background text-[#D94E28] dark:text-[#F0643C]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 font-display text-lg font-bold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {item.body}
                    </p>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Clean Split Section: Light & Dark Readiness + Release */}
      <section className="bg-background py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="grid items-center gap-8 rounded-2xl border border-border bg-card p-7 sm:p-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-[#D94E28] dark:text-[#F0643C]" />
                  <span>Ready to install on Android</span>
                </div>
                <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  Get Yatriq on your phone in under a minute.
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Install the signed release APK directly with no Play Store wait, no forced sign-in,
                  and full compatibility across modern ARM64 and ARMv7 Android devices.
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <ApkDownloadAction label="Download Android APK" size="lg" />
                  <Link
                    to="/about"
                    className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    <span>Read Data &amp; Architecture</span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
                <div className="rounded-xl border border-border bg-background p-4">
                  <Compass className="h-4 w-4 text-[#D94E28] dark:text-[#F0643C]" />
                  <p className="mt-2.5 font-display text-sm font-bold text-foreground">
                    Live Map Fallback
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Interactive OpenStreetMap corridor view works reliably even on budget devices.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background p-4">
                  <Layers className="h-4 w-4 text-[#D94E28] dark:text-[#F0643C]" />
                  <p className="mt-2.5 font-display text-sm font-bold text-foreground">
                    Light &amp; Dark Modes
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    High-contrast surfaces tuned for bright daylight stands and night travel.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background p-4 sm:col-span-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#D94E28] dark:text-[#F0643C]" />
                    <p className="font-display text-sm font-bold text-foreground">
                      Honest Status Labels
                    </p>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Scheduled estimates are always separated from active GPS telemetry—never
                    misleading commuters with fake live pins.
                  </p>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
