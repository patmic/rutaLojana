const url = new URL("./logo.svg", import.meta.url).href;

/** Logo de Ruta Lojana. Va junto al nombre escrito, por eso no lleva texto alternativo. */
export function Logo({ className }: { className?: string }) {
  return <img src={url} alt="" width={262} height={279} className={className} />;
}
