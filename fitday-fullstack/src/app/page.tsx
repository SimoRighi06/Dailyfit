import { DashboardClient } from "@/app/components/dashboard-client";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next"

export default function HomePage() {
  return(
    <>
      <DashboardClient />
      <Analytics />
      <SpeedInsights />
    </>
  );
}
