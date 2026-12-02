"use client";
import { motion, useScroll, useTransform } from "motion/react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { useMedia } from "./hooks";

/** Le tessere (WebGPU): caricate solo nel browser, per non pesare sul primo disegno. */
const AeroShards = dynamic(() => import("./AeroShards"), { ssr: false });

/** false dove WebGPU manca: l'hero rimette al loro posto i fili in SVG. */
const Gpu = createContext(true);
export const useGpu = () => useContext(Gpu);

/**
 * Lo sfondo unico del sito: un solo campo (avorio, menta che si accende a destra) fermo dietro
 * a tutta la pagina, con le tessere che scorrono. Le sezioni non hanno fondi propri.
 * Nell'hero della home le tessere sono piene; scendendo (e nelle altre pagine) fanno un passo indietro e restano fondo.
 */
export function SfondoSito({ children }: { children: React.ReactNode }) {
  const largo = useMedia("(min-width: 768px)", true);
  const [gpu, setGpu] = useState(true);
  const casa = usePathname() === "/";
  const { scrollY } = useScroll();
  const presenza = useTransform(scrollY, [0, 720], casa ? [1, 0.3] : [0.45, 0.3]);
  return (
    <Gpu.Provider value={gpu}>
      <div className="relative isolate">
        {/* h-lvh: l'altezza non cambia quando su mobile compare o sparisce la barra del browser */}
        <div className="site-sfondo pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh" aria-hidden>
          {gpu && (
            <motion.div className="absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent_36%,black_70%)] md:[mask-image:none]" style={{ opacity: presenza }}>
              <AeroShards
                lightMode
                shardColor="#2F6B63"
                accentColor="#183B39"
                placement="full"
                markers="dots"
                count={largo ? 1300 : 650}
                scale={largo ? 1.45 : 1.3}
                shardSize={largo ? 1.45 : 1.15}
                speed={0.7}
                billow={1.2}
                depthOfField={0.6}
                vignette={0.45}
                grain={0.03}
                glow={0}
                mouseStrength={0.5}
                parallax={0.35}
                pulseOnClick={false}
                holdToGather={false}
                onError={() => setGpu(false)}
              />
            </motion.div>
          )}
          {/* velo d'avorio a sinistra, dove sta il testo: resta leggibile sopra le tessere */}
          <div className="absolute inset-0 hidden bg-[linear-gradient(90deg,#E4EDE7_0%,rgba(228,237,231,0.85)_34%,transparent_60%)] md:block" />
        </div>
        {children}
      </div>
    </Gpu.Provider>
  );
}
