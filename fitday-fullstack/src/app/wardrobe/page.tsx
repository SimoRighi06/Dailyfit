import { RequireAuth } from "@/app/components/require-auth";
import { WardrobePage } from "@/features/wardrobe/wardrobe-page";

export default function Page() {
  return (
    <RequireAuth titleKey="nav.wardrobe" descriptionKey="gate.wardrobe">
      <WardrobePage />
    </RequireAuth>
  );
}
