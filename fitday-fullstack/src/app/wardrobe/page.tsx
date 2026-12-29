import type { Metadata } from "next";
import { RequireAuth } from "@/app/components/require-auth";
import { WardrobePage } from "@/features/wardrobe/wardrobe-page";

// Senza accesso mostra solo l'invito a entrare: niente da indicizzare.
export const metadata: Metadata = { robots: { index: false } };

export default function Page() {
  return (
    <RequireAuth titleKey="nav.wardrobe" descriptionKey="gate.wardrobe">
      <WardrobePage />
    </RequireAuth>
  );
}
