import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Piani e prezzi · Daily Fit",
  description: "Il piano gratuito e Daily Fit Pro a confronto: limiti, funzioni e prezzi.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
