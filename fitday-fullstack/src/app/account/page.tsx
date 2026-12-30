import type { Metadata } from "next";
import { RequireAuth } from "@/app/components/require-auth";
import { AccountClient } from "./account-client";

export const metadata: Metadata = { title: "Il mio account · Daily Fit", robots: { index: false } };

export default function Page() {
  return (
    <RequireAuth titleKey="account.title" descriptionKey="gate.account">
      <AccountClient />
    </RequireAuth>
  );
}
