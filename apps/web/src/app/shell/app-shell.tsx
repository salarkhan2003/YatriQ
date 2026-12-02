import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { ExternalLink, Moon, Sun } from "lucide-react";

import { ApkDownloadAction } from "@/components/launch-showcase";
import { ScrollProgressBar } from "@/components/scroll-effects";
import { releasesPageUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/about", label: "About" },
];

export function AppShell() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof document !== "undefined" && document.documentElement.classList.contains("dark")) {
      return "dark";
    }
    return "light";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("yatriq-web-theme", theme);
    } catch {
      // Ignore storage failures in restricted browsers.
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#0b0c0e" : "#f8f7f4");
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground transition-colors duration-200">
      <ScrollProgressBar />

      <header className="sticky top-0 z-40 border-b border-border bg-background/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <NavLink to="/" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
              <img
                src="/logo.png"
                alt="Yatriq"
                className="h-7 w-7 object-contain"
              />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold tracking-tight text-foreground">
                  Yatriq
                </span>
                <span className="hidden rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground sm:inline-block">
                  TRANSIT
                </span>
              </div>
              <p className="text-[11px] font-medium text-muted-foreground">
                Live Routes &amp; Stops
              </p>
            </div>
          </NavLink>

          <nav aria-label="Primary navigation" className="flex items-center gap-1.5 sm:gap-2">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light theme" : "Dark theme"}
              className="ml-1 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <div className="hidden sm:block">
              <ApkDownloadAction label="Get APK" size="md" />
            </div>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-border bg-card/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-display text-base font-bold text-foreground">Yatriq</span>
              <span className="rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Independent App
              </span>
            </div>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Built by an independent individual developer for public bus commuters across Andhra
              Pradesh. Not affiliated with or endorsed by APSRTC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-muted-foreground">
            <NavLink to="/" className="hover:text-foreground">
              Overview
            </NavLink>
            <NavLink to="/about" className="hover:text-foreground">
              About &amp; Legal
            </NavLink>
            <a
              href={releasesPageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <span>Releases</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <ApkDownloadAction label="Download APK" size="md" variant="outline" />
          </div>
        </div>
      </footer>
    </div>
  );
}
