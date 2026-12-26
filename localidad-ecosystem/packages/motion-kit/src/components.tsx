import { MotionConfig, motion } from "motion/react";
import { createContext, useContext, type ReactNode } from "react";
import { defaultMotion, presets, type MotionSettings } from "./presets";

const Context = createContext<MotionSettings>(defaultMotion);

/** Aplica el estilo del negocio y respeta "reducir movimiento" del sistema. */
export function MotionProvider({
  motion: settings,
  children,
}: {
  motion: MotionSettings;
  children: ReactNode;
}) {
  return (
    <Context value={settings}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </Context>
  );
}

export function useMotionPreset() {
  const settings = useContext(Context);
  return { ...presets[settings.preset], duration: settings.durationMs / 1000 };
}

/** Aparece al montarse. `index` escalona los elementos de una lista. */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  const p = useMotionPreset();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: p.distance }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: p.duration, ease: p.ease, delay: Math.min(index, 8) * p.stagger }}
    >
      {children}
    </motion.div>
  );
}

export type BannerAnimation = "slide-in" | "fade" | "pulse";

/** Entrada de un banner de promoción según la animación que eligió el negocio. */
export function Banner({
  animation,
  index = 0,
  className,
  children,
}: {
  animation: BannerAnimation;
  index?: number;
  className?: string;
  children: ReactNode;
}) {
  const p = useMotionPreset();
  const from = {
    "slide-in": { opacity: 0, x: 24 },
    fade: { opacity: 0 },
    pulse: { opacity: 0, scale: 0.92 },
  }[animation];
  const to = animation === "pulse" ? { opacity: 1, scale: [0.92, 1.03, 1] } : { opacity: 1, x: 0 };
  return (
    <motion.div
      className={className}
      initial={from}
      whileInView={to}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: p.duration * 1.2, ease: p.ease, delay: index * p.stagger }}
    >
      {children}
    </motion.div>
  );
}
