import type { Metadata } from "next";
import { LegalPage } from "@/app/components/legal-page";

export const metadata: Metadata = {
  title: "Termini di servizio · Daily Fit",
  description: "Le regole per usare Daily Fit, il guardaroba digitale con avatar 3D.",
};

export default function Page() {
  return <LegalPage doc="terms" />;
}
