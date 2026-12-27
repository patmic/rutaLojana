import { assetUrl, smallUrl, type Product } from "@localidad/api-sdk";
import { Sheet } from "@localidad/design-system";
import { Model3D } from "@localidad/viewer-kit";

export function ThreeSheet({
  product,
  onClose,
}: {
  product: Product | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!product} title={product?.name ?? ""} onClose={onClose} wide>
      {product?.model_url && (
        <>
          <Model3D
            src={assetUrl(product.model_url)}
            alt={`${product.name} en 3D`}
            poster={smallUrl(product.image_url)}
          />
          <p className="pt-3 text-center text-muted">Gíralo con el dedo.</p>
        </>
      )}
    </Sheet>
  );
}
