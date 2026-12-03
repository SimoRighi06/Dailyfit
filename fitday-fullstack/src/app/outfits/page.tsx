import { RequireAuth } from "@/app/components/require-auth";
import { OutfitsClient } from "@/app/components/outfits-client";

export default function Page() {
  return (
    <RequireAuth titleKey="nav.outfits" descriptionKey="gate.outfits">
      <OutfitsClient />
    </RequireAuth>
  );
}
