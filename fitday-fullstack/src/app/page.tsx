import { DashboardClient } from "@/app/components/dashboard-client";
import { Analytics } from "@vercel/analytics/next"

export default function HomePage() {
  return(
    <>
      <DashboardClient />
      <Analytics />
    </>
  );
}
