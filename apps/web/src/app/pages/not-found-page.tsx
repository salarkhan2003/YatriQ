import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/use-page-title";

export function NotFoundPage() {
  usePageTitle("Page not found");

  return (
    <div className="container grid min-h-[60vh] place-items-center py-16 text-center">
      <div className="max-w-md">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">404</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">This route does not exist</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          The page may not be part of this foundation build yet.
        </p>
        <Button asChild className="mt-6">
          <Link to="/">
            <ArrowLeft aria-hidden="true" />
            Back to overview
          </Link>
        </Button>
      </div>
    </div>
  );
}