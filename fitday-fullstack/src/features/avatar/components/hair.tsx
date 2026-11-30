"use client";

import { useMemo } from "react";
import * as THREE from "three";
import type { HairStyle } from "../lib/types";

const CROWN: readonly (readonly [number, number, number, number])[] = Array.from({ length: 18 }, (_, i) => {
  const t = (i + 0.5) / 18;
  const theta = t * 1.22;
  const phi = i * 2.399963;
  const r = 0.099;
  return [
    r * Math.sin(theta) * Math.cos(phi),
    0.02 + r * Math.cos(theta),
    r * Math.sin(theta) * Math.sin(phi) - 0.006,
    0.03 + ((i * 7) % 3) * 0.005,
  ] as const;
});

const NAPE: readonly (readonly [number, number, number])[] = [
  [-0.06, -0.045, -0.062], [0, -0.055, -0.07], [0.06, -0.045, -0.062],
  [-0.082, -0.01, -0.04], [0.082, -0.01, -0.04], [0, -0.02, -0.082],
];

export function Hair({ style, color, wireframe }: { style: HairStyle; color: string; wireframe: boolean }) {
  const sheenColor = useMemo(() => `#${new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.35).getHexString()}`, [color]);
  const dark = useMemo(() => `#${new THREE.Color(color).multiplyScalar(0.6).getHexString()}`, [color]);

  const hairProps = {
    color,
    roughness: style === "rasati" ? 0.9 : 0.62,
    sheen: 0.5,
    sheenColor,
    sheenRoughness: 0.5,
    clearcoat: 0.12,
    wireframe,
    side: THREE.DoubleSide,
  } as const;

  const capScale = style === "rasati" ? 1.006 : 1.04;

  return (
    <group>
      {/* calotta base con attaccatura scoperta */}
      <mesh position={[0, 0.018, -0.008]} rotation={[-0.33, 0, 0]} scale={[capScale, capScale * 1.02, capScale]} castShadow>
        <sphereGeometry args={[0.1, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
        <meshPhysicalMaterial {...hairProps} />
      </mesh>

      {style === "corti" &&
        [-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.091, -0.018, 0.012]} scale={[0.008, 0.02, 0.014]} castShadow>
            <sphereGeometry args={[1, 12, 10]} />
            <meshPhysicalMaterial {...hairProps} />
          </mesh>
        ))}

      {style === "lunghi" && (
        <>
          <mesh position={[0, -0.1, -0.052]} scale={[0.096, 0.155, 0.078]} castShadow>
            <sphereGeometry args={[1, 32, 24]} />
            <meshPhysicalMaterial {...hairProps} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.086, -0.095, 0.028]} rotation={[0, 0, side * 0.06]} castShadow>
              <capsuleGeometry args={[0.026, 0.15, 8, 16]} />
              <meshPhysicalMaterial {...hairProps} />
            </mesh>
          ))}
        </>
      )}

      {style === "ricci" && (
        <>
          {CROWN.map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]} castShadow>
              <sphereGeometry args={[r, 16, 14]} />
              <meshPhysicalMaterial {...hairProps} />
            </mesh>
          ))}
          {NAPE.map(([x, y, z], i) => (
            <mesh key={`n-${i}`} position={[x, y, z]} castShadow>
              <sphereGeometry args={[0.028, 14, 12]} />
              <meshPhysicalMaterial {...hairProps} />
            </mesh>
          ))}
        </>
      )}

      {style === "raccolti" && (
        <>
          <mesh position={[0, 0.07, -0.098]} castShadow>
            <sphereGeometry args={[0.043, 24, 20]} />
            <meshPhysicalMaterial {...hairProps} />
          </mesh>
          <mesh position={[0, 0.045, -0.09]} rotation={[1.2, 0, 0]}>
            <torusGeometry args={[0.02, 0.006, 10, 24]} />
            <meshStandardMaterial color={dark} roughness={0.5} wireframe={wireframe} />
          </mesh>
        </>
      )}
    </group>
  );
}