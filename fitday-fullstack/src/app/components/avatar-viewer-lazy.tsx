"use client";
import dynamic from "next/dynamic";
import { Component, type ComponentProps, type ReactNode } from "react";
import type { AvatarViewer as Viewer } from "./avatar-viewer";

/**
 * three.js e React Three Fiber pesano parecchio: il visualizzatore 3D viene scaricato
 * a parte, dopo il resto della pagina. Il canvas era già solo lato client.
 */
const LazyViewer = dynamic(
  () => import("./avatar-viewer").then((mod) => mod.AvatarViewer),
  { ssr: false },
);

type Props = ComponentProps<typeof Viewer>;

/**
 * Se il browser non supporta WebGL (o il contesto 3D si perde) l'errore resta confinato qui:
 * al posto dell'avatar rimane uno spazio vuoto della stessa altezza, il resto della pagina funziona.
 */
class ViewerBoundary extends Component<{ height: Props["height"]; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.warn("[avatar] visualizzatore 3D non disponibile:", error); }
  render() {
    if (this.state.failed) return <div aria-hidden="true" style={{ height: this.props.height ?? 350 }} />;
    return this.props.children;
  }
}

export function AvatarViewer(props: Props) {
  return (
    <ViewerBoundary height={props.height}>
      <LazyViewer {...props} />
    </ViewerBoundary>
  );
}
