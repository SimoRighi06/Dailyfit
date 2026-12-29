"use client";
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/* Fuori dal componente: il compilatore React tratta come immutabili i valori restituiti dagli hook. */
function installEnvironment(gl: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(gl);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.75;
  return () => {
    scene.environment = null;
    env.dispose();
    pmrem.dispose();
  };
}

/** Luce da studio generata localmente: nessun file da scaricare, nessuna richiesta a siti esterni. */
export function StudioEnvironment() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const remove = installEnvironment(gl, scene);
    invalidate();
    return remove;
  }, [gl, scene, invalidate]);
  return null;
}
