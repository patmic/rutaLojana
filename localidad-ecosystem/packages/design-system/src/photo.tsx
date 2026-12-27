import { assetUrl, smallUrl } from "@localidad/api-sdk";

/** Foto con su versión liviana: cada pantalla baja la que necesita. */
export function Photo({
  url,
  alt = "",
  sizes = "100vw",
  eager,
  className,
}: {
  url: string;
  alt?: string;
  sizes?: string;
  /** Solo para la foto principal, que se ve al abrir. */
  eager?: boolean;
  className?: string;
}) {
  const large = assetUrl(url);
  const small = smallUrl(url)!;
  return (
    <img
      src={large}
      srcSet={small === large ? undefined : `${small} 640w, ${large} 1600w`}
      sizes={sizes}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      decoding="async"
      className={className}
    />
  );
}
