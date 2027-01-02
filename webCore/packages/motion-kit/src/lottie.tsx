import { useEffect, useRef } from "react";

/** Animación Lottie decorativa. La librería se descarga solo si hace falta. */
export function LottiePlayer({ src, className }: { src: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    const still =
      "lite" in document.documentElement.dataset ||
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    void import("lottie-web/build/player/lottie_light").then(({ default: lottie }) => {
      if (disposed || !ref.current) return;
      const animation = lottie.loadAnimation({
        container: ref.current,
        path: src,
        renderer: "svg",
        loop: !still,
        autoplay: !still,
      });
      stop = () => animation.destroy();
    });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [src]);
  return <div ref={ref} className={className} aria-hidden="true" />;
}
