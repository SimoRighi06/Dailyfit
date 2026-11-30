"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { SLOT_META } from "../lib/presets";
import type { AvatarConfig, Slot } from "../lib/types";
import { useGarmentAsset } from "../lib/use-garment-asset";
import { Face } from "./face";
import { Hair } from "./hair";

const V2 = (x: number, y: number) => new THREE.Vector2(x, y);

const SHIRT_PROFILE = [V2(0.186, 0.98), V2(0.184, 1.03), V2(0.166, 1.11), V2(0.16, 1.17), V2(0.171, 1.27), V2(0.184, 1.37), V2(0.188, 1.45), V2(0.18, 1.51), V2(0.148, 1.55), V2(0.094, 1.572), V2(0.06, 1.582)];
const PELVIS_PROFILE = [V2(0.166, 0.93), V2(0.172, 0.99), V2(0.17, 1.06), V2(0.163, 1.11)];
const LEG_PROFILE = [V2(0.097, 0.965), V2(0.094, 0.86), V2(0.083, 0.7), V2(0.073, 0.55), V2(0.069, 0.46), V2(0.063, 0.33), V2(0.051, 0.2), V2(0.048, 0.155)];
const SLEEVE_PROFILE = [V2(0.076, 0.03), V2(0.073, -0.05), V2(0.067, -0.13), V2(0.063, -0.185)];
const UPPER_ARM_PROFILE = [V2(0.053, 0.01), V2(0.05, -0.1), V2(0.046, -0.22), V2(0.043, -0.3)];
const FOREARM_PROFILE = [V2(0.042, 0), V2(0.038, -0.1), V2(0.031, -0.2), V2(0.027, -0.26)];

function shade(hex: string, factor: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(factor).getHexString()}`;
}
function mixHex(a: string, b: string, t: number): string {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
}

function useSlotColor(slot: AvatarConfig["slots"][Slot], key: Slot): { color: string; texture: THREE.CanvasTexture | null; showPrint: boolean } {
  const fallback = slot.colorOverride ?? slot.garment?.color ?? SLOT_META[key].defaultColor;
  const asset = useGarmentAsset(slot.garment?.photo, fallback);
  const color = slot.colorOverride ?? asset?.color ?? slot.garment?.color ?? SLOT_META[key].defaultColor;
  return { color, texture: asset?.texture ?? null, showPrint: slot.showPrint && !!asset?.texture };
}

export function HumanModel({ config, wireframe }: { config: AvatarConfig; wireframe: boolean }) {
  const bodyRef = useRef<THREE.Group>(null);
  const chestRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const armLRef = useRef<THREE.Group>(null);
  const armRRef = useRef<THREE.Group>(null);

  const top = useSlotColor(config.slots.top, "top");
  const bottom = useSlotColor(config.slots.bottom, "bottom");
  const shoes = useSlotColor(config.slots.shoes, "shoes");

  const skinProps = useMemo(
    () => ({
      color: config.skin,
      roughness: 0.55,
      sheen: 0.3,
      sheenColor: mixHex(config.skin, "#ffffff", 0.3),
      clearcoat: 0.05,
      wireframe,
      side: THREE.DoubleSide,
    }),
    [config.skin, wireframe],
  );

  const fit = config.fit;

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    const breath = Math.sin(t * 1.35) * 0.011;

    if (bodyRef.current) {
      bodyRef.current.rotation.z = Math.sin(t * 0.5) * 0.014;
      bodyRef.current.position.y = Math.sin(t * 1.05) * 0.005;
    }
    if (chestRef.current) {
      chestRef.current.scale.set(fit * (1 + breath * 0.6), 1 + breath, fit * (1 + breath * 0.6));
    }
    if (armLRef.current) armLRef.current.rotation.z = -(0.16 + Math.sin(t * 0.8) * 0.02);
    if (armRRef.current) armRRef.current.rotation.z = 0.16 + Math.sin(t * 0.8 + 1.3) * 0.02;
    if (headRef.current) {
      const targetY = state.pointer.x * 0.35 + Math.sin(t * 0.3) * 0.04;
      const targetX = -state.pointer.y * 0.14;
      headRef.current.rotation.y += (targetY - headRef.current.rotation.y) * 0.06;
      headRef.current.rotation.x += (targetX - headRef.current.rotation.x) * 0.06;
    }
  });

  const garmentProps = (color: string, roughness: number) =>
    ({ color, roughness, metalness: 0.02, sheen: 0.2, sheenColor: mixHex(color, "#ffffff", 0.25), wireframe, side: THREE.DoubleSide }) as const;

  return (
    <group position={[0, -1.05, 0]} scale={[config.build, config.height, config.build]}>
      <group ref={bodyRef}>
        {/* ---------- gambe / pantaloni ---------- */}
        <mesh scale={[fit, 1, 0.7 * fit]} castShadow receiveShadow>
          <latheGeometry args={[PELVIS_PROFILE, 40]} />
          <meshPhysicalMaterial {...garmentProps(bottom.color, 0.9)} />
        </mesh>

        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.093, 0, 0]} rotation={[0, side * 0.06, 0]}>
            <mesh scale={[fit, 1, 0.85 * fit]} castShadow receiveShadow>
              <latheGeometry args={[LEG_PROFILE, 36]} />
              <meshPhysicalMaterial {...garmentProps(bottom.color, 0.9)} />
            </mesh>
            <mesh position={[0, 0.16, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[fit, 0.85 * fit, 1]}>
              <torusGeometry args={[0.049, 0.007, 8, 28]} />
              <meshPhysicalMaterial {...garmentProps(shade(bottom.color, 0.8), 0.9)} />
            </mesh>
            {/* foto capo come patch sulla coscia destra */}
            {side === 1 && bottom.showPrint && bottom.texture && (
              <mesh position={[0, 0.8, 0]} scale={[1, 1, 0.85]} renderOrder={2}>
                <cylinderGeometry args={[0.096, 0.099, 0.16, 20, 1, true, -0.55, 1.1]} />
                <meshPhysicalMaterial
                  map={bottom.texture}
                  transparent
                  depthWrite={false}
                  polygonOffset
                  polygonOffsetFactor={-2}
                  roughness={0.85}
                  wireframe={wireframe}
                />
              </mesh>
            )}
            {/* calzino */}
            <mesh position={[0, 0.135, 0]} castShadow>
              <cylinderGeometry args={[0.047, 0.047, 0.075, 20]} />
              <meshStandardMaterial color="#f4f2ec" roughness={0.85} wireframe={wireframe} />
            </mesh>
          </group>
        ))}

        {/* ---------- scarpe ---------- */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.098, 0, 0.02]} rotation={[0, side * 0.1, 0]}>
            <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.34]} castShadow>
              <capsuleGeometry args={[0.052, 0.15, 8, 18]} />
              <meshStandardMaterial color="#26262b" roughness={0.7} wireframe={wireframe} />
            </mesh>
            <mesh position={[0, 0.034, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.36]} castShadow>
              <capsuleGeometry args={[0.05, 0.145, 8, 18]} />
              <meshStandardMaterial color="#f2efe7" roughness={0.6} wireframe={wireframe} />
            </mesh>
            <mesh position={[0, 0.066, -0.005]} scale={[0.049, 0.046, 0.105]} castShadow>
              <sphereGeometry args={[1, 28, 22]} />
              <meshPhysicalMaterial color={shoes.color} roughness={0.55} clearcoat={0.3} wireframe={wireframe} />
            </mesh>
            <mesh position={[0, 0.052, 0.082]} scale={[0.046, 0.034, 0.052]} castShadow>
              <sphereGeometry args={[1, 24, 18]} />
              <meshPhysicalMaterial color={mixHex(shoes.color, "#ffffff", 0.15)} roughness={0.5} clearcoat={0.3} wireframe={wireframe} />
            </mesh>
            <mesh position={[0, 0.075, -0.06]} scale={[0.042, 0.04, 0.045]} castShadow>
              <sphereGeometry args={[1, 20, 16]} />
              <meshPhysicalMaterial color={shade(shoes.color, 0.75)} roughness={0.6} wireframe={wireframe} />
            </mesh>
            {[0, 1, 2].map((i) => (
              <mesh key={i} position={[0, 0.086, 0.015 + i * 0.022]} rotation={[0.35, 0, 0]}>
                <boxGeometry args={[0.052, 0.006, 0.013]} />
                <meshStandardMaterial color="#ece9e1" roughness={0.7} wireframe={wireframe} />
              </mesh>
            ))}
          </group>
        ))}

        {/* ---------- busto / top (respira) ---------- */}
        <group ref={chestRef}>
          <mesh scale={[1, 1, 0.68]} castShadow receiveShadow>
            <latheGeometry args={[SHIRT_PROFILE, 48]} />
            <meshPhysicalMaterial {...garmentProps(top.color, 0.85)} />
          </mesh>
          {/* colletto */}
          <mesh position={[0, 1.578, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.68, 1]}>
            <torusGeometry args={[0.06, 0.011, 10, 32]} />
            <meshPhysicalMaterial {...garmentProps(shade(top.color, 0.82), 0.85)} />
          </mesh>
          {/* foto capo indossata: stampa curva sul petto */}
          {top.showPrint && top.texture && (
            <mesh position={[0, 1.31, 0]} scale={[1, 1, 0.68]} renderOrder={2}>
              <cylinderGeometry args={[0.193, 0.168, 0.3, 28, 1, true, -0.72, 1.44]} />
              <meshPhysicalMaterial
                map={top.texture}
                transparent
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-2}
                roughness={0.8}
                wireframe={wireframe}
              />
            </mesh>
          )}
        </group>

        {/* ---------- braccia ---------- */}
        <group ref={armLRef} position={[-0.195, 1.487, 0]} rotation={[0.03, 0, -0.16]}>
          <Arm side={-1} topColor={top.color} fit={fit} wireframe={wireframe} skinProps={skinProps} garmentProps={garmentProps} />
        </group>
        <group ref={armRRef} position={[0.195, 1.487, 0]} rotation={[0.03, 0, 0.16]}>
          <Arm side={1} topColor={top.color} fit={fit} wireframe={wireframe} skinProps={skinProps} garmentProps={garmentProps} />
        </group>

        {/* ---------- collo + testa ---------- */}
        <mesh position={[0, 1.6, 0]} castShadow>
          <cylinderGeometry args={[0.047, 0.052, 0.12, 24]} />
          <meshPhysicalMaterial {...skinProps} />
        </mesh>
        <group ref={headRef} position={[0, 1.72, 0]}>
          <Face skin={config.skin} hairColor={config.hairColor} eyes={config.eyes} wireframe={wireframe} />
          <Hair style={config.hairStyle} color={config.hairColor} wireframe={wireframe} />
        </group>
      </group>
    </group>
  );
}

function Arm({
  side,
  topColor,
  fit,
  skinProps,
  garmentProps,
}: {
  side: number;
  topColor: string;
  fit: number;
  wireframe: boolean;
  skinProps: { color: string; roughness: number; sheen: number; sheenColor: string; clearcoat: number; wireframe: boolean; side: THREE.Side };
  garmentProps: (color: string, roughness: number) => { color: string; roughness: number; metalness: number; sheen: number; sheenColor: string; wireframe: boolean; side: THREE.Side };
}) {
  return (
    <group>
      {/* manica corta */}
      <mesh scale={[fit, 1, fit]} castShadow>
        <latheGeometry args={[SLEEVE_PROFILE, 28]} />
        <meshPhysicalMaterial {...garmentProps(topColor, 0.85)} />
      </mesh>
      <mesh position={[0, -0.185, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[fit, fit, 1]}>
        <torusGeometry args={[0.063, 0.008, 8, 24]} />
        <meshPhysicalMaterial {...garmentProps(shade(topColor, 0.82), 0.85)} />
      </mesh>
      {/* braccio */}
      <mesh castShadow>
        <latheGeometry args={[UPPER_ARM_PROFILE, 24]} />
        <meshPhysicalMaterial {...skinProps} />
      </mesh>
      <group position={[0, -0.3, 0]} rotation={[-0.14, 0, 0]}>
        <mesh castShadow>
          <latheGeometry args={[FOREARM_PROFILE, 24]} />
          <meshPhysicalMaterial {...skinProps} />
        </mesh>
        {/* mano */}
        <mesh position={[0, -0.285, 0.004]} scale={[0.03, 0.042, 0.018]} castShadow>
          <sphereGeometry args={[1, 20, 16]} />
          <meshPhysicalMaterial {...skinProps} />
        </mesh>
        {[-0.018, -0.006, 0.006, 0.018].map((x) => (
          <mesh key={x} position={[x, -0.325, 0.006]} rotation={[0, 0, x * -2]} castShadow>
            <capsuleGeometry args={[0.0065, 0.032, 4, 8]} />
            <meshPhysicalMaterial {...skinProps} />
          </mesh>
        ))}
        <mesh position={[side * -0.026, -0.29, 0.012]} rotation={[0, 0, side * -0.5]} castShadow>
          <capsuleGeometry args={[0.007, 0.026, 4, 8]} />
          <meshPhysicalMaterial {...skinProps} />
        </mesh>
      </group>
    </group>
  );
}