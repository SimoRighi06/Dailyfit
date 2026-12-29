import type { Metadata } from "next";
import { RequireAuth } from "@/app/components/require-auth";
import { OutfitsClient } from "@/app/components/outfits-client";

// Senza accesso mostra solo l'invito a entrare: niente da indicizzare.
export const metadata: Metadata = { robots: { index: false } };

export default function Page() {
  return (
    <RequireAuth titleKey="nav.outfits" descriptionKey="gate.outfits">
      <OutfitsClient />
    </RequireAuth>
  );
}
