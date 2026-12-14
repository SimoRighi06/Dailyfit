"use client";
import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import type { FitdayAvatarProps } from "./fitday-avatar";

/** three.js + dati del corpo arrivano solo quando l'avatar serve davvero, mai durante il rendering lato server. */
const Lazy = dynamic(() => import("./fitday-avatar").then((m) => m.FitdayAvatar), {
  ssr: false,
  loading: () => <div aria-hidden="true" style={{ minHeight: 320 }} />,
});

/** Senza WebGL (o se il contesto 3D si perde) l'errore resta qui: al suo posto uno spazio vuoto. */
class Boundary extends Component<{ height: FitdayAvatarProps["height"]; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn("[avatar] visualizzatore 3D non disponibile:", error); }
  render() {
    if (this.state.failed) return <div aria-hidden="true" style={{ height: this.props.height ?? 520 }} />;
    return this.props.children;
  }
}

export function FitdayAvatar(props: FitdayAvatarProps) {
  return (
    <Boundary height={props.height}>
      <Lazy {...props} />
    </Boundary>
  );
}
