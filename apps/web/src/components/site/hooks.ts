"use client";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";

/** Media query senza salti all'idratazione: sul server vale `serverValue`. */
export function useMedia(query: string, serverValue = false) {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => serverValue);
}

/** Dimensioni reali di un elemento (le scene SVG si disegnano in pixel, senza distorsioni). */
export function useSize<T extends HTMLElement>() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const obs = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: T | null) => {
    obs.current?.disconnect();
    if (!node) return;
    obs.current = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSize((s) => (Math.abs(s.w - width) < 1 && Math.abs(s.h - height) < 1 ? s : { w: Math.round(width), h: Math.round(height) }));
    });
    obs.current.observe(node);
  }, []);
  return [ref, size] as const;
}

/** Generatore deterministico: le scene sono identiche a ogni caricamento. */
export function seme(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tratto a spirale (il cavo del telefono fisso) da A verso B, seguito da una curva fino a B. */
export function spirale(ax: number, ay: number, bx: number, by: number, opts: { quota?: number; raggio?: number; passo?: number } = {}) {
  const { quota = 0.42, raggio = 7, passo = 15 } = opts;
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const len = dist * quota;
  const giri = Math.max(2, Math.round(len / passo));
  const n = giri * 14;
  let d = `M${ax.toFixed(1)},${ay.toFixed(1)}`;
  let px = ax;
  let py = ay;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const th = t * giri * Math.PI * 2;
    // asse che avanza + cerchio: il cappio del cavo
    const cx = ax + ux * len * t;
    const cy = ay + uy * len * t;
    const ox = raggio * (Math.cos(th) - 1);
    const oy = raggio * Math.sin(th);
    px = cx + ux * ox - uy * oy;
    py = cy + uy * ox + ux * oy;
    d += ` L${px.toFixed(1)},${py.toFixed(1)}`;
  }
  const k = dist * 0.22;
  d += ` C${(px + ux * k).toFixed(1)},${(py + uy * k).toFixed(1)} ${(bx - k).toFixed(1)},${by.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`;
  return d;
}
