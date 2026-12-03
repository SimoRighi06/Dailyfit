import { redirect } from "next/navigation";
import { AppShell } from "@/app/components/app-shell";
import { AdminPanel } from "./admin-panel";
import { isAdminEmail } from "@/lib/server/admin";
import { createClient } from "@/lib/supabase/server";
import "./admin.css";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fadmin");
  if (!user.email_confirmed_at || !isAdminEmail(user.email)) redirect("/");

  return (
    <AppShell title="Console admin" eyebrow="Gestione utenti e accessi">
      <AdminPanel />
    </AppShell>
  );
}
