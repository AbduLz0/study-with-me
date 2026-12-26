import { motion } from "motion/react";
import { useEffect } from "react";
import { Nib } from "@/components/companion/Nib";

/** A short goodbye. Any click or key closes the app right away. */
export function Farewell({ message, onSkip }: { message: string; onSkip: () => void }) {
  useEffect(() => { window.addEventListener("keydown", onSkip); return () => window.removeEventListener("keydown", onSkip); }, [onSkip]);
  return (
    <motion.div role="status" onClick={onSkip} className="fixed inset-0 z-[90] grid place-content-center justify-items-center gap-4 bg-paper/95" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
      <div className="size-32"><Nib mood="happy" /></div><p className="text-[1.15rem]">{message}</p>
    </motion.div>
  );
}
