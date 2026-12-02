"use client";
import { ContactShadows, Environment, Lightformer, useTexture } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { type MotionValue, useInView } from "motion/react";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/**
 * Il telefono di Aida Personal in 3D (three.js + React Three Fiber): scocca petrolio con i bordi smussati,
 * vetro nero, isola dinamica, tasti e fotocamere; sullo schermo le schermate reali dell'app, in dissolvenza.
 * Si inclina con lo scorrimento, segue il puntatore, si gira trascinandolo e accenna un mezzo giro a ogni cambio di schermata.
 */

// Misure in unità di scena (un iPhone 16 Pro, in scala).
const SCHERMO_W = 1.34;
const SCHERMO_H = SCHERMO_W * (2622 / 1206);
const CORPO_W = 1.43;
const CORPO_H = 3.0;
const CORPO_D = 0.15;
const R_SCHERMO = 0.185;
const R_CORPO = 0.23;
const SMUSSO = 0.035;

const PETROLIO = "#3B746C";
const VETRO = "#060A09";

/** Rettangolo arrotondato centrato nell'origine. */
function rettangolo(w: number, h: number, r: number) {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Superficie piana arrotondata con le coordinate di texture da 0 a 1 sull'intero rettangolo. */
function lastra(w: number, h: number, r: number) {
  const g = new THREE.ShapeGeometry(rettangolo(w, h, r), 32);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
  return g;
}

/** Scocca: rettangolo arrotondato estruso, con i bordi smussati come il telaio di un telefono. */
function scocca() {
  const g = new THREE.ExtrudeGeometry(rettangolo(CORPO_W - SMUSSO * 2, CORPO_H - SMUSSO * 2, R_CORPO - SMUSSO), {
    depth: CORPO_D - SMUSSO * 2,
    bevelEnabled: true,
    bevelThickness: SMUSSO,
    bevelSize: SMUSSO,
    bevelSegments: 8,
    curveSegments: 40,
  });
  g.center();
  return g;
}

function Tasto({ x, y, h }: { x: number; y: number; h: number }) {
  return (
    <mesh position={[x, y, 0]}>
      <boxGeometry args={[0.03, h, 0.06]} />
      <meshStandardMaterial color={PETROLIO} metalness={0.62} roughness={0.3} envMapIntensity={1.5} />
    </mesh>
  );
}

function Obiettivo({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, -CORPO_D / 2 - 0.028]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh>
        <cylinderGeometry args={[0.105, 0.105, 0.03, 40]} />
        <meshStandardMaterial color="#20413D" metalness={0.9} roughness={0.25} />
      </mesh>
      <mesh position={[0, -0.016, 0]}>
        <cylinderGeometry args={[0.072, 0.072, 0.005, 40]} />
        <meshPhysicalMaterial color="#050909" metalness={0.2} roughness={0.05} clearcoat={1} />
      </mesh>
    </group>
  );
}

interface Props {
  schermate: string[];
  attiva: number;
  scorrimento: MotionValue<number>;
  fermo: boolean;
}

function Telefono({ schermate, attiva, scorrimento, fermo, puntatore, trascina }: Props & { puntatore: React.RefObject<{ x: number; y: number }>; trascina: React.RefObject<number> }) {
  const gruppo = useRef<THREE.Group>(null);
  const materiali = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const giro = useRef({ off: 0, vel: 0 });
  const prima = useRef(attiva);
  const texture = useTexture(schermate, (txs) => {
    for (const t of Array.isArray(txs) ? txs : [txs]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
    }
  });
  const geo = useMemo(() => ({ corpo: scocca(), vetro: lastra(SCHERMO_W + 0.045, SCHERMO_H + 0.045, R_SCHERMO + 0.02), schermo: lastra(SCHERMO_W, SCHERMO_H, R_SCHERMO), isola: lastra(0.37, 0.108, 0.054), piastra: lastra(0.56, 0.58, 0.15) }), []);
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);

  // a ogni cambio di schermata il telefono accenna un mezzo giro e torna
  useEffect(() => {
    if (prima.current === attiva) return;
    prima.current = attiva;
    if (!fermo) giro.current.vel += 5.5;
  }, [attiva, fermo]);

  useFrame((state, dt) => {
    const g = gruppo.current;
    if (!g) return;
    const d = Math.min(dt, 1 / 30);
    const t = state.clock.elapsedTime;
    const p = fermo ? 0.45 : scorrimento.get();
    const s = giro.current;
    s.vel += (-s.off * 38 - s.vel * 7) * d;
    s.off += s.vel * d;
    const px = fermo ? 0 : (puntatore.current?.x ?? 0);
    const py = fermo ? 0 : (puntatore.current?.y ?? 0);
    const ry = THREE.MathUtils.lerp(-0.62, 0.38, p) + px * 0.2 + s.off + (trascina.current ?? 0);
    const rx = THREE.MathUtils.lerp(0.16, -0.06, p) - py * 0.12;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, ry, 5, d);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, rx, 5, d);
    g.rotation.z = fermo ? 0 : Math.sin(t * 0.55) * 0.018;
    g.position.y = fermo ? 0.12 : 0.12 + Math.sin(t * 0.9) * 0.045;
    materiali.current.forEach((m, i) => {
      if (m) m.opacity = fermo ? (i === attiva ? 1 : 0) : THREE.MathUtils.damp(m.opacity, i === attiva ? 1 : 0, 7, d);
    });
  });

  const fronte = CORPO_D / 2;
  return (
    <group ref={gruppo}>
      <mesh geometry={geo.corpo}>
        <meshPhysicalMaterial color={PETROLIO} metalness={0.62} roughness={0.3} clearcoat={0.5} clearcoatRoughness={0.2} envMapIntensity={1.5} />
      </mesh>
      {/* vetro frontale e schermo */}
      <mesh geometry={geo.vetro} position={[0, 0, fronte + 0.001]}>
        <meshPhysicalMaterial color={VETRO} roughness={0.08} clearcoat={1} />
      </mesh>
      <mesh position={[0, 0, fronte + 0.0015]} geometry={geo.schermo}>
        <meshBasicMaterial color="#F5F7F2" toneMapped={false} />
      </mesh>
      {texture.map((tx, i) => (
        <mesh key={i} geometry={geo.schermo} position={[0, 0, fronte + 0.002 + i * 0.0004]} renderOrder={i + 1}>
          <meshBasicMaterial
            ref={(m: THREE.MeshBasicMaterial | null) => {
              materiali.current[i] = m;
            }}
            map={tx}
            transparent
            opacity={i === attiva ? 1 : 0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
      <mesh geometry={geo.isola} position={[0, SCHERMO_H / 2 - 0.115, fronte + 0.004]} renderOrder={10}>
        <meshBasicMaterial color="#000000" />
      </mesh>
      {/* tasti laterali */}
      <Tasto x={-CORPO_W / 2 - 0.006} y={0.86} h={0.16} />
      <Tasto x={-CORPO_W / 2 - 0.006} y={0.56} h={0.3} />
      <Tasto x={-CORPO_W / 2 - 0.006} y={0.2} h={0.3} />
      <Tasto x={CORPO_W / 2 + 0.006} y={0.5} h={0.46} />
      {/* retro: piastra delle fotocamere (vista da dietro, in alto a sinistra) */}
      <mesh geometry={geo.piastra} position={[0.38, 1.06, -fronte - 0.012]} rotation={[0, Math.PI, 0]}>
        <meshPhysicalMaterial color="#44827A" metalness={0.45} roughness={0.16} clearcoat={1} envMapIntensity={1.4} side={THREE.DoubleSide} />
      </mesh>
      <Obiettivo x={0.25} y={1.19} />
      <Obiettivo x={0.51} y={1.06} />
      <Obiettivo x={0.25} y={0.93} />
    </group>
  );
}

export default function Telefono3D({ schermate, attiva, scorrimento, fermo, className, piatto }: Props & { className?: string; piatto?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const inVista = useInView(box, { margin: "200px 0px" });
  const puntatore = useRef({ x: 0, y: 0 });
  const trascina = useRef(0);

  // il puntatore sulla pagina inclina il telefono; trascinandolo lo si gira
  useEffect(() => {
    if (fermo) return;
    const el = box.current;
    if (!el) return;
    let presa: { x: number; base: number } | null = null;
    let ritorno = 0;
    const muovi = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      puntatore.current.x = THREE.MathUtils.clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 1.2), -1, 1);
      puntatore.current.y = THREE.MathUtils.clamp((e.clientY - (r.top + r.height / 2)) / (r.height * 1.2), -1, 1);
      if (presa) trascina.current = THREE.MathUtils.clamp(presa.base + (e.clientX - presa.x) * 0.012, -3.4, 3.4);
    };
    const giu = (e: PointerEvent) => {
      cancelAnimationFrame(ritorno);
      presa = { x: e.clientX, base: trascina.current };
      el.setPointerCapture(e.pointerId);
    };
    const su = () => {
      presa = null;
      // torna alla posa con una molla smorzata
      const passo = () => {
        trascina.current *= 0.9;
        if (Math.abs(trascina.current) > 0.002) ritorno = requestAnimationFrame(passo);
        else trascina.current = 0;
      };
      ritorno = requestAnimationFrame(passo);
    };
    window.addEventListener("pointermove", muovi, { passive: true });
    el.addEventListener("pointerdown", giu);
    el.addEventListener("pointerup", su);
    el.addEventListener("pointercancel", su);
    return () => {
      cancelAnimationFrame(ritorno);
      window.removeEventListener("pointermove", muovi);
      el.removeEventListener("pointerdown", giu);
      el.removeEventListener("pointerup", su);
      el.removeEventListener("pointercancel", su);
    };
  }, [fermo]);

  return (
    <div ref={box} className={className} style={{ touchAction: "pan-y", cursor: fermo ? undefined : "grab" }}>
      <Canvas camera={{ position: [0, 0, 6.7], fov: 30 }} dpr={[1, 2]} frameloop={inVista ? "always" : "never"} fallback={piatto} gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }} aria-hidden>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 4, 5]} intensity={1.3} />
        <directionalLight position={[-4, 1, -3]} intensity={0.6} color="#B8D8C5" />
        <Suspense fallback={null}>
          <Telefono schermate={schermate} attiva={attiva} scorrimento={scorrimento} fermo={fermo} puntatore={puntatore} trascina={trascina} />
          <Environment resolution={256}>
            <Lightformer form="rect" intensity={2.2} position={[0, 3, 4]} scale={[6, 1.6, 1]} />
            <Lightformer form="rect" intensity={1.4} color="#B8D8C5" position={[-4.5, 0.5, 1.5]} rotation-y={Math.PI / 2} scale={[4, 7, 1]} />
            <Lightformer form="rect" intensity={0.9} position={[4.5, -0.5, 1.5]} rotation-y={-Math.PI / 2} scale={[4, 7, 1]} />
            <Lightformer form="ring" intensity={1.2} position={[0, -2, -4]} scale={3} />
          </Environment>
        </Suspense>
        <ContactShadows position={[0, -1.66, 0]} opacity={0.38} scale={6} blur={2.6} far={3.2} resolution={256} color="#102927" />
      </Canvas>
    </div>
  );
}
