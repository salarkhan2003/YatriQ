import { Link } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Calculator, Info, Scale, User } from "lucide-react";

import { ApkDownloadAction } from "@/components/launch-showcase";
import { Reveal } from "@/components/scroll-effects";
import { usePageTitle } from "@/hooks/use-page-title";

const DISCLOSURES = [
  {
    icon: User,
    title: "Independent Individual Developer Project",
    body: "Yatriq is designed, built, and maintained independently by an individual developer as a free commuter convenience utility. It is not a corporate product or an official public transport portal.",
  },
  {
    icon: Scale,
    title: "No Partnership or Affiliation with APSRTC",
    body: "Yatriq has no affiliation, partnership, sponsorship, licensing arrangement, or official endorsement with the Andhra Pradesh State Road Transport Corporation (APSRTC) or any state transport authority. All service categories, route designations, and trademarks belong strictly to their respective owners and appear solely for commuter reference.",
  },
  {
    icon: Calculator,
    title: "How Fare Estimates in the App Are Derived (Not Official APSRTC Fares)",
    body: "Any approximate fare indicators shown inside the Yatriq mobile app are NOT provided by APSRTC and are NOT fetched from an official ticketing or reservation API. Instead, the app calculates rough estimates mathematically using publicly referenced per-kilometer slab guidelines for each bus service category multiplied by estimated road/route distance between stops (with standard minimum-fare rounding and ghat-section adjustments where applicable). Actual counter or online ticket prices charged by APSRTC may differ due to official fare stages, highway tolls, festive revisions, concessions, or operational surcharges.",
  },
  {
    icon: Info,
    title: "Source Data & Status Transparency",
    body: "Displayed schedules, stand directories, and vehicle positions rely on publicly accessible open transit feeds and reference timetables. Live bus updates and timetable-derived estimates are labeled differently based on upstream availability; service alerts or disruptions not published upstream may not appear in real time.",
  },
  {
    icon: AlertTriangle,
    title: "Informational Use Only — No Warranty or Liability",
    body: "All transit and fare estimate information is provided strictly on an 'as-is' and 'as-available' basis without warranties of completeness, punctuality, seat availability, or tariff accuracy. Yatriq does not issue tickets or process bookings. The developer accepts no liability for missed buses, fare differences, route diversions, schedule changes, or travel decisions made using the app. Always confirm exact ticket prices and departures at official bus stands or conductors.",
  },
];

export function AboutPage() {
  usePageTitle("About & Legal Notice — Yatriq");

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16">
      <Reveal>
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground">
          <span>About &amp; Legal Notice</span>
        </div>

        <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          About Yatriq
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Yatriq is an independent Android commuter companion created by an individual developer to
          make public bus routes, bus stand lookups, and service tiers easier to read on the go.
        </p>
      </Reveal>

      <div className="mt-10 grid gap-5">
        {DISCLOSURES.map((section, idx) => {
          const Icon = section.icon;
          return (
            <Reveal key={section.title} delayMs={idx * 60}>
              <section className="rounded-2xl border border-border bg-card p-6">
                <div className="flex items-start gap-4">
                  <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-[#D94E28] dark:text-[#F0643C]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-foreground">
                      {section.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {section.body}
                    </p>
                  </div>
                </div>
              </section>
            </Reveal>
          );
        })}
      </div>

      <Reveal delayMs={260}>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6">
          <p className="max-w-lg text-xs leading-relaxed text-muted-foreground">
            Privacy note: browsing routes, stops, and saved bus stands requires no account
            creation. Saved preferences remain stored locally on your device.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Overview</span>
            </Link>
            <ApkDownloadAction label="Download APK" size="md" />
          </div>
        </div>
      </Reveal>
    </div>
  );
}
