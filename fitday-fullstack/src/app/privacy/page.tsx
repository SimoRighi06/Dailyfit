import type { Metadata } from "next";
import { LegalPage } from "@/app/components/legal-page";

export const metadata: Metadata = {
  title: "Informativa sulla privacy · Daily Fit",
  description: "Quali dati usa Daily Fit, perché, chi li vede e come farli correggere o cancellare.",
};

export default function Page() {
  return <LegalPage doc="privacy" />;
}
