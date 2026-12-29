import type { CSSProperties } from "react";
import { cx } from "./controls";

/** Texto que sube palabra por palabra al entrar en la pantalla. */
export function Words({ children, className }: { children: string; className?: string }) {
  return (
    <span className={cx("words", className)}>
      {children.split(/\s+/).flatMap((w, i) => [
        i > 0 && " ",
        <span key={i} style={{ "--i": i } as CSSProperties}>
          <span>{w}</span>
        </span>,
      ])}
    </span>
  );
}
