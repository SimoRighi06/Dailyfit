import type { Metadata } from "next";
import { LegalPage } from "@/app/components/legal-page";

export const metadata: Metadata = {
  title: "Cookie · Daily Fit",
  description: "Daily Fit usa solo cookie tecnici: quali sono, a cosa servono e quanto durano.",
};

export default function Page() {
  return <LegalPage doc="cookie" />;
}
