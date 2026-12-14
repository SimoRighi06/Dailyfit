import type { Metadata } from "next";
import { Anton, Space_Grotesk, Space_Mono } from "next/font/google";
import { LanguageProvider } from "@/lib/i18n";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--ff-display" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--ff-body" });
const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--ff-mono" });

const description = "Carica i tuoi vestiti, crea il tuo avatar 3D e ricevi ogni giorno un look con i capi che hai già. Gratis, senza carta.";

export const metadata: Metadata = {
  title: "FITDAY — Il tuo guardaroba digitale",
  description,
  applicationName: "FITDAY",
  openGraph: {
    type: "website",
    siteName: "FITDAY",
    title: "FITDAY — Un look ogni giorno con quello che hai già",
    description,
    locale: "it_IT",
  },
  twitter: { card: "summary", title: "FITDAY — Un look ogni giorno con quello che hai già", description },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="it" className={`${anton.variable} ${grotesk.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* tema chiaro/scuro prima del primo disegno, senza lampi */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body><LanguageProvider>{children}</LanguageProvider></body>
    </html>
  );
}