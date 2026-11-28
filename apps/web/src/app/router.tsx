import { createBrowserRouter } from "react-router-dom";

import { AppShell } from "@/app/shell/app-shell";
import { AboutPage } from "@/app/pages/about-page";
import { HomePage } from "@/app/pages/home-page";
import { NetworkPage } from "@/app/pages/network-page";
import { NotFoundPage } from "@/app/pages/not-found-page";
import { RouteErrorPage } from "@/app/pages/route-error-page";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "network", element: <NetworkPage /> },
      { path: "about", element: <AboutPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);