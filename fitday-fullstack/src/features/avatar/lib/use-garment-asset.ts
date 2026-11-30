"use client";

import { useEffect, useState } from "react";
import { getGarmentAsset, type GarmentAsset } from "./image";

export function useGarmentAsset(photo: string | null | undefined, fallback: string): GarmentAsset | null {
  const [resolved, setResolved] = useState<{
    photo: string | null | undefined;
    fallback: string;
    asset: GarmentAsset;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!photo) return () => {
      active = false;
    };
    getGarmentAsset(photo, fallback).then((result) => {
      if (active) setResolved({ photo, fallback, asset: result });
    });
    return () => {
      active = false;
    };
  }, [photo, fallback]);

  if (!resolved || resolved.photo !== photo || resolved.fallback !== fallback) return null;
  return resolved.asset;
}