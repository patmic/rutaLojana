import { money, type Product } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Empty,
  LoadError,
  Skeleton,
  Stepper,
  Tabs,
  useAsync,
} from "@localidad/design-system";
import { MotionProvider, Reveal } from "@localidad/motion-kit";
import { useClient, useSession, type MfeProps, type SiteSession } from "@localidad/site-kit";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import "./styles.css";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function App({ session }: MfeProps) {
  useSession(session);
  const client = useClient(session, "mfe-catalog");
  const menu = useAsync(() => client.get("/api/catalog/menu"), [client]);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const settings = session.site.modules.find((m) => m.key === "catalog")?.settings as
    { layout?: string } | undefined;

  const visible = useMemo(() => {
    const q = plain(search.trim());
    return (menu.data ?? [])
      .filter((c) => q || category === "all" || c.category_id === category)
      .map((c) => ({
        ...c,
        products: c.products.filter(
          (p) => !q || plain(`${p.name} ${p.description} ${p.tags.join(" ")}`).includes(q),
        ),
      }))
      .filter((c) => c.products.length > 0);
  }, [menu.data, category, search]);

  if (menu.error && !menu.data) return <LoadError error={menu.error} retry={menu.reload} />;
  if (!menu.data)
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  if (menu.data.length === 0)
    return <Empty title="La carta está en preparación">Vuelve pronto.</Empty>;

  return (
    <MotionProvider motion={session.site.theme.motion}>
      <div className="grid grid-cols-1 gap-5">
        <label className="relative">
          <span className="sr-only">Buscar en la carta</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 size-5 text-muted"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar en la carta"
            className="min-h-11 w-full rounded-control border border-line bg-surface pl-11 pr-3 text-base"
          />
        </label>
        {!search && (
          <Tabs
            label="Categorías"
            value={category}
            onChange={setCategory}
            tabs={[
              { key: "all", label: "Todo" },
              ...menu.data.map((c) => ({ key: c.category_id, label: c.name })),
            ]}
          />
        )}
        {visible.length === 0 && (
          <Empty title="No encontramos ese plato">Prueba con otra palabra.</Empty>
        )}
        {visible.map((c) => (
          <section key={c.category_id} aria-label={c.name}>
            <h3 className="mb-3 text-xl font-bold">{c.name}</h3>
            <ul
              className={settings?.layout === "list" ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}
            >
              {c.products.map((p, i) => (
                <li key={p.product_id} className="min-w-0">
                  <Reveal index={i} className="h-full">
                    <ProductCard product={p} session={session} />
                  </Reveal>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </MotionProvider>
  );
}

function ProductCard({ product, session }: { product: Product; session: SiteSession }) {
  const quantity = session.cart.find((l) => l.product_id === product.product_id)?.quantity ?? 0;
  const set = (n: number) => session.setQuantity(product, n);
  return (
    <article className="flex h-full gap-4 rounded-card border border-line bg-surface p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h4 className="text-lg font-bold leading-snug">{product.name}</h4>
        {product.description && <p className="text-muted">{product.description}</p>}
        {product.tags.length > 0 && (
          <p className="flex flex-wrap gap-1.5 pt-1">
            {product.tags.map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </p>
        )}
        <div className="mt-auto flex min-h-11 flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-lg font-bold tabular-nums">
            {money(product.price, product.currency)}
          </span>
          {session.has("orders") &&
            (quantity > 0 ? (
              <Stepper
                label={`Cantidad de ${product.name}`}
                value={quantity}
                min={0}
                max={99}
                onChange={set}
              />
            ) : (
              <Button onClick={() => set(1)} aria-label={`Agregar ${product.name} al pedido`}>
                Agregar
              </Button>
            ))}
        </div>
      </div>
      {product.image_url && (
        <img
          src={product.image_url}
          alt=""
          loading="lazy"
          className="size-24 shrink-0 rounded-control object-cover"
        />
      )}
    </article>
  );
}
