import type { Theme } from "@localidad/api-sdk";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, type RefObject } from "react";
import { presets } from "./presets";

gsap.registerPlugin(ScrollTrigger);

/**
 * Efecto de la portada al desplazarse, con GSAP ScrollTrigger. `parallax` mueve
 * los elementos con data-depth a distinta velocidad.
 */
export function useHeroScroll(ref: RefObject<HTMLElement | null>, theme: Theme["motion"]) {
  useEffect(() => {
    const hero = ref.current;
    if (!hero || "lite" in document.documentElement.dataset) return;
    const mm = gsap.matchMedia();
    mm.add(
      "(prefers-reduced-motion: no-preference)",
      () => {
        const scrollTrigger = { trigger: hero, start: "top top", end: "bottom top", scrub: true };
        if (theme.scroll === "parallax") {
          gsap.utils.toArray<HTMLElement>("[data-depth]", hero).forEach((el) => {
            gsap.to(el, { yPercent: Number(el.dataset.depth) * 100, ease: "none", scrollTrigger });
          });
        } else {
          const y = theme.scroll === "fade-up" ? -presets[theme.preset].distance * 2 : 0;
          gsap.to("[data-hero-copy]", { opacity: 0.15, y, ease: "none", scrollTrigger });
        }
      },
      hero,
    );
    return () => mm.revert();
  }, [ref, theme.scroll, theme.preset]);
}
