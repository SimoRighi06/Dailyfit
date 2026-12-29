import type { Metadata } from "next";
import { hasSession } from "@/lib/server/proaccount";
import { ProaccountLogin, ProaccountUsers } from "./proaccount";
import "./proaccount.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Abbonamenti · Daily Fit", robots: { index: false, follow: false } };

export default async function ProaccountPage() {
  return (await hasSession()) ? <ProaccountUsers /> : <ProaccountLogin />;
}
