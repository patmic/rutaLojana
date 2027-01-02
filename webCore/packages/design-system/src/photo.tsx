import { assetUrl, mediumUrl, smallUrl } from "@localidad/api-sdk";

/**
 * Foto con sus versiones livianas: cada pantalla baja la que necesita. La mediana mide 1080 y se
 * anuncia como 1200: los celulares piden entre 1081 y 1179, y por ese pelo bajarían la grande,
 * que pesa el doble y ahí se ve igual.
 */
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
      srcSet={
        small === large ? undefined : `${small} 640w, ${mediumUrl(url)} 1200w, ${large} 1600w`
      }
      sizes={sizes}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      decoding="async"
      className={className}
    />
  );
}
