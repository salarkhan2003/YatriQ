import { Link } from "react-router-dom";
import { ArrowRight, BellRing, IndianRupee, Radio, Sparkles } from "lucide-react";

import {
  ApkDownloadAction,
  AppCapabilityShowcase,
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
  { code: "NH16", route: "Vijayawada → Visakhapatnam", tier: "Super Luxury", detail: "348 km" },
  { code: "NH16", route: "Tirupati → Vijayawada", tier: "Garuda Plus", detail: "388 km" },
  { code: "NH65", route: "Guntur → Hyderabad", tier: "Amaravati AC", detail: "292 km" },
  { code: "NH216", route: "Rajahmundry → Kakinada", tier: "Non-Stop Express", detail: "64 km" },
  { code: "NH44", route: "Kurnool → Anantapur", tier: "Ultra Deluxe", detail: "145 km" },
  { code: "NH16", route: "Nellore → Tirupati", tier: "Pallevelugu", detail: "132 km" },
];

export function HomePage() {
  usePageTitle("Yatriq — Live Bus Tracking & Route Companion");

  return (
    <div className="overflow-x-hidden">
      {/* Hero Section */}
      <section className="relative border-b border-border bg-background">
        <div className="pointer-events-none absolute inset-0 opacity-75">
          <NetworkMotionCanvas />
          <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/70 to-background" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 sm:pb-24 sm:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <Reveal>
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-semibold text-foreground sm:text-xs">
                  <span className="h-2 w-2 rounded-full bg-[#D94E28] dark:bg-[#F0643C]" />
                  <span>Independent Android Companion • Public Transit</span>
                </div>
              </Reveal>

              <Reveal delayMs={60}>
                <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-foreground sm:mt-5 sm:text-5xl lg:text-[3.35rem] lg:leading-[1.06]">
                  Every bus tier, corridor, and stand clearly in your pocket.
                </h1>
              </Reveal>

              <Reveal delayMs={120}>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:mt-5 sm:text-lg">
                  Built for daily intercity and rural commuters across Andhra Pradesh. Clear service
                  categories, fast corridor search, estimated trip fares, and saved bus stands for
                  everyday Android phones.
                </p>
              </Reveal>

              <Reveal delayMs={180}>
                <div className="mt-7 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <ApkDownloadAction
                    label="Download Android APK"
                    size="lg"
                    className="w-full sm:w-auto"
                  />
                  <a
                    href="#features"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted sm:w-auto"
                  >
                    <span>Explore App Features</span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </a>
                </div>
              </Reveal>

              {/* Key Metrics Bar */}
              <Reveal delayMs={240}>
                <div className="mt-8 grid grid-cols-2 gap-2.5 sm:mt-10 sm:grid-cols-4 sm:gap-3">
                  <div className="rounded-xl border border-border bg-card p-3 sm:p-3.5">
                    <p className="font-display text-xl font-bold tabular-nums text-foreground sm:text-2xl">
                      <CountUp target={14} />
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
                      Bus Service Tiers
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3 sm:p-3.5">
                    <p className="font-display text-xl font-bold tabular-nums text-foreground sm:text-2xl">
                      <CountUp target={26} />
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
                      District Transit Hubs
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3 sm:p-3.5">
                    <p className="font-display text-xl font-bold tabular-nums text-foreground sm:text-2xl">
                      <CountUp target={100} suffix="%" />
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
                      Stand Data Indexed
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3 sm:p-3.5">
                    <p className="font-display text-xl font-bold tabular-nums text-foreground sm:text-2xl">
                      0
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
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
      <section id="routes" className="border-b border-border bg-card/40 py-12 sm:py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D94E28] dark:text-[#F0643C]">
                  Fleet &amp; Corridor Coverage
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  14 bus service categories, easy to spot at a glance.
                </h2>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground sm:text-sm">
                From village-link Pallevelugu buses to long-haul Amaravati and Garuda Plus coaches,
                every route category stands out clearly.
              </p>
            </div>
          </Reveal>
        </div>

        {/* Row 1: Bus Tiers */}
        <div className="mt-7 overflow-hidden sm:mt-8">
          <div className="animate-marquee flex w-max gap-2.5 px-4 sm:gap-3">
            {[...SERVICE_TIERS, ...SERVICE_TIERS].map((tier, idx) => (
              <span
                key={`${tier}-${idx}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground sm:px-4"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#D94E28] dark:bg-[#F0643C]" />
                {tier}
              </span>
            ))}
          </div>
        </div>

        {/* Row 2: Popular Corridors */}
        <div className="mt-3 overflow-hidden sm:mt-3.5">
          <div className="animate-marquee-reverse flex w-max gap-2.5 px-4 sm:gap-3">
            {[...CORRIDOR_CARDS, ...CORRIDOR_CARDS].map((card, idx) => (
              <CorridorChip
                key={`${card.route}-${idx}`}
                code={card.code}
                route={card.route}
                tier={card.tier}
                detail={card.detail}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Feature Stage */}
      <section id="features" className="border-b border-border bg-background py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="mb-8 flex flex-col justify-between gap-3 sm:mb-10 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D94E28] dark:text-[#F0643C]">
                  App Capabilities
                </p>
                <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  See how daily rides work in Yatriq.
                </h2>
              </div>
              <p className="max-w-xs text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Tap any tab below to preview how the Android app behaves at the bus stand.
              </p>
            </div>
          </Reveal>

          <Reveal delayMs={70}>
            <AppCapabilityShowcase />
          </Reveal>
        </div>
      </section>

      {/* Release & App Highlights */}
      <section className="bg-background py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="grid items-center gap-8 rounded-2xl border border-border bg-card p-6 sm:p-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-[#D94E28] dark:text-[#F0643C]" />
                  <span>Ready to install on Android</span>
                </div>
                <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  Get Yatriq on your phone in under a minute.
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Install the Android release APK directly with no Play Store wait, no mandatory
                  account login, and smooth performance across everyday Android phones.
                </p>

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <ApkDownloadAction
                    label="Download Android APK"
                    size="lg"
                    className="w-full sm:w-auto"
                  />
                  <Link
                    to="/about"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted sm:w-auto"
                  >
                    <span>About &amp; Legal Notice</span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
                <div className="rounded-xl border border-border bg-background p-4">
                  <IndianRupee className="h-4 w-4 text-[#D94E28] dark:text-[#F0643C]" />
                  <p className="mt-2.5 font-display text-sm font-bold text-foreground">
                    Estimated Fare Guide
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Approximate route fare ranges per category for planning only—not issued by
                    APSRTC.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background p-4">
                  <BellRing className="h-4 w-4 text-[#D94E28] dark:text-[#F0643C]" />
                  <p className="mt-2.5 font-display text-sm font-bold text-foreground">
                    Boarding Reminders
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Get notified locally before your bus reaches your selected stand.
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background p-4 sm:col-span-2">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-[#D94E28] dark:text-[#F0643C]" />
                    <p className="font-display text-sm font-bold text-foreground">
                      Separate Live &amp; Timetable Signals
                    </p>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Live GPS arrivals and scheduled reference timings carry distinct indicators so
                    commuters always know what kind of arrival window is shown.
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
