import { FileDown } from "lucide-react";
import { motion } from "motion/react";

export const DropHint = () => (
  <motion.div className="pointer-events-none fixed inset-4 z-[80] grid place-content-center justify-items-center gap-3 rounded-[2rem] border-2 border-dashed border-accent bg-accent-soft/90 text-accent-strong" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
    <FileDown size={40} strokeWidth={1.6} /><p className="text-lg font-[560]">Drop your slides here</p>
  </motion.div>
);
