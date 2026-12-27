import type { Product } from "@localidad/api-sdk";
import { Sheet, toast } from "@localidad/design-system";
import { ProductOptions, type SiteSession } from "@localidad/site-kit";

export function OptionsSheet({
  product,
  session,
  onClose,
}: {
  product: Product | undefined;
  session: SiteSession;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!product} title={product?.name ?? ""} onClose={onClose}>
      {product && (
        <ProductOptions
          key={product.product_id}
          product={product}
          onAdd={(choice) => {
            session.add(product, choice);
            toast("Agregado a tu pedido");
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}
