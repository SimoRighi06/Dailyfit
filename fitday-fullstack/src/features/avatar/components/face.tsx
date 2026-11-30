"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

function mix(a: string, b: string, t: number): string {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
}

export function Face({
  skin,
  hairColor,
  eyes,
  wireframe,
}: {
  skin: string;
  hairColor: string;
  eyes: string;
  wireframe: boolean;
}) {
  const eyesRef = useRef<THREE.Group>(null);
  const blink = useRef({ next: 2.2 });

  const lips = useMemo(() => mix(skin, "#a4574e", 0.55), [skin]);
  const blush = useMemo(() => mix(skin, "#c96a5a", 0.3), [skin]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const group = eyesRef.current;
    if (!group) return;
    const b = blink.current;
    if (t >= b.next) {
      const p = (t - b.next) / 0.24;
      if (p >= 1) {
        b.next = t + 2.2 + Math.random() * 3.4;
        group.scale.y = 1;
      } else {
        group.scale.y = 1 - Math.sin(p * Math.PI) * 0.94;
      }
    }
  });

  const skinProps = { color: skin, roughness: 0.55, sheen: 0.3, sheenColor: mix(skin, "#ffffff", 0.3), clearcoat: 0.05, wireframe, side: THREE.DoubleSide } as const;

  return (
    <group>
      {/* cranio + mandibola */}
      <mesh position={[0, 0.012, 0]} scale={[0.094, 0.104, 0.098]} castShadow>
        <sphereGeometry args={[1, 48, 40]} />
        <meshPhysicalMaterial {...skinProps} />
      </mesh>
      <mesh position={[0, -0.035, 0.012]} scale={[0.08, 0.062, 0.082]} castShadow>
        <sphereGeometry args={[1, 40, 32]} />
        <meshPhysicalMaterial {...skinProps} />
      </mesh>

      {/* orecchie */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.093, 0, 0.004]} scale={[0.012, 0.022, 0.016]} castShadow>
          <sphereGeometry args={[1, 20, 16]} />
          <meshPhysicalMaterial {...skinProps} />
        </mesh>
      ))}

      {/* occhi (gruppo che sbatte le palpebre) */}
      <group ref={eyesRef} position={[0, 0.012, 0]}>
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.038, 0, 0.086]}>
            <mesh scale={[1, 1, 0.62]}>
              <sphereGeometry args={[0.0165, 24, 20]} />
              <meshPhysicalMaterial color="#f6f1ea" roughness={0.25} clearcoat={0.6} wireframe={wireframe} />
            </mesh>
            <mesh position={[0, 0, 0.0095]}>
              <sphereGeometry args={[0.0078, 20, 16]} />
              <meshPhysicalMaterial color={eyes} roughness={0.3} clearcoat={0.5} wireframe={wireframe} />
            </mesh>
            <mesh position={[0, 0, 0.0135]}>
              <sphereGeometry args={[0.0038, 14, 12]} />
              <meshStandardMaterial color="#14100c" roughness={0.2} wireframe={wireframe} />
            </mesh>
            <mesh position={[0.003, 0.0035, 0.0155]}>
              <sphereGeometry args={[0.0016, 8, 8]} />
              <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={1.6} wireframe={wireframe} />
            </mesh>
          </group>
        ))}
      </group>

      {/* sopracciglia */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.038, 0.045, 0.09]} rotation={[0, 0, side * -0.12]} castShadow>
          <capsuleGeometry args={[0.0045, 0.03, 4, 10]} />
          <meshPhysicalMaterial color={hairColor} roughness={0.75} wireframe={wireframe} />
        </mesh>
      ))}

      {/* naso */}
      <mesh position={[0, -0.008, 0.1]} scale={[0.011, 0.018, 0.013]} castShadow>
        <sphereGeometry args={[1, 20, 16]} />
        <meshPhysicalMaterial {...skinProps} />
      </mesh>

      {/* labbra */}
      <mesh position={[0, -0.042, 0.09]} scale={[0.023, 0.0055, 0.008]}>
        <sphereGeometry args={[1, 20, 12]} />
        <meshPhysicalMaterial color={lips} roughness={0.6} wireframe={wireframe} />
      </mesh>
      <mesh position={[0, -0.052, 0.088]} scale={[0.019, 0.0065, 0.009]}>
        <sphereGeometry args={[1, 20, 12]} />
        <meshPhysicalMaterial color={lips} roughness={0.55} wireframe={wireframe} />
      </mesh>

      {/* zigomi */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.055, -0.02, 0.076]} scale={[0.02, 0.012, 0.01]}>
          <sphereGeometry args={[1, 14, 12]} />
          <meshStandardMaterial color={blush} transparent opacity={0.45} roughness={0.8} wireframe={wireframe} />
        </mesh>
      ))}
    </group>
  );
}