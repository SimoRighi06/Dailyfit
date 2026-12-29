"use client";
import { useEffect } from "react";
import { AppShell } from "@/app/components/app-shell";
import { useI18n } from "@/lib/i18n";
import { LEGAL, type Block } from "@/lib/legal/content";
import { LEGAL_UPDATED, OWNER } from "@/lib/legal/owner";
import type { LegalDoc } from "@/lib/legal/paths";
import "./legal.css";

const URL_RE = /(https:\/\/[^\s)]+)/;

/** Testo con gli indirizzi web cliccabili. */
function Text({ children }: { children: string }) {
  return <>{children.split(URL_RE).map((part, i) => i % 2
    ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part.replace("https://", "")}</a>
    : part)}</>;
}

function Owner() {
  const { t } = useI18n();
  if (!OWNER.name || !OWNER.email) return <p className="notice error" role="alert">{t("legal.ownerMissing")}</p>;
  return (
    <address className="legal-owner">
      <strong>{OWNER.name}</strong>
      {OWNER.address && <span>{OWNER.address}</span>}
      {OWNER.vat && <span>{t("legal.vat")} {OWNER.vat}</span>}
      <a href={`mailto:${OWNER.email}`}>{OWNER.email}</a>
    </address>
  );
}

function BlockView({ block }: { block: Block }) {
  if (typeof block === "string") return <p><Text>{block}</Text></p>;
  if ("owner" in block) return <Owner />;
  if ("list" in block) return <ul>{block.list.map((item) => <li key={item}><Text>{item}</Text></li>)}</ul>;
  const { head, rows } = block.table;
  return (
    <table className="legal-table">
      <thead><tr>{head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row[0]}>{row.map((cell, i) => <td key={i} data-label={head[i]}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const { t, language } = useI18n();
  const text = LEGAL[language][doc];
  useEffect(() => { document.title = `${text.title} · Daily Fit`; }, [text.title]);

  return (
    <AppShell title={text.title} eyebrow="Daily Fit">
      <article className="card card-pad legal">
        <p className="legal-lead">{text.lead}</p>
        <p className="muted small">
          {t("legal.updated")} <time dateTime={LEGAL_UPDATED}>{new Date(`${LEGAL_UPDATED}T12:00:00Z`).toLocaleDateString(language === "en" ? "en-GB" : language, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</time>
          {language !== "it" && <> · {t("legal.translation")}</>}
        </p>
        {text.sections.map((section, i) => (
          <section key={section.title}>
            <h2>{i + 1}. {section.title}</h2>
            {section.blocks.map((block, j) => <BlockView key={j} block={block} />)}
          </section>
        ))}
      </article>
    </AppShell>
  );
}
