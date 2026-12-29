import Image from "next/image";

/** Logo ufficiale DAILY FIT. È bianco e verde: va sempre su fondo nero. */
export function Logo() {
  return <Image className="brand-logo" src="/logo.webp" alt="Daily Fit" width={640} height={130} priority />;
}
