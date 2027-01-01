import type { MenuCategory, Product } from "@localidad/api-sdk";
import { Button, Empty, LoadError, Skeleton, useAsync, Words } from "@localidad/design-system";
import { MotionProvider, Reveal } from "@localidad/motion-kit";
import { atPlace, RATED_EVENT, useClient, useSession, type MfeProps } from "@localidad/site-kit";
import { Search, X } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CategoryNav, categoryId } from "./CategoryNav";
import { DishPhoto, DishRow, DishSheet } from "./Dish";
import { OptionsSheet } from "./OptionsSheet";
import { PhotoCard, Row } from "./ProductCard";
import "./styles.css";
import { ThreeSheet } from "./ThreeSheet";

const MANY = 12;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function App({ session }: MfeProps) {
  useSession(session);
  const client = useClient(session, "mfe-catalog");
  // Cada local tiene su menú. Al cambiar de local se ve el anterior hasta que llega el nuevo.
  const menu = useAsync(
    () => client.get("/api/catalog/menu", atPlace(session.location)),
    [client, session.location],
    true,
  );
  useEffect(() => {
    if (menu.data) session.fit(menu.data);
  }, [session, menu.data]);
  // Solo se califica lo que se pide aquí. Si no responden, la carta sigue igual.
  const rated = session.has("orders");
  const ratings = useAsync(
    () => (rated ? client.get("/api/orders/ratings") : Promise.resolve(undefined)),
    [client, rated],
  );
  useEffect(() => {
    const refresh = () => void ratings.reload();
    addEventListener(RATED_EVENT, refresh);
    return () => removeEventListener(RATED_EVENT, refresh);
  }, [ratings.reload]);
  const [search, setSearch] = useState("");
  const [choosing, setChoosing] = useState<Product>();
  const [open, setOpen] = useState<Product>();
  const [in3d, setIn3d] = useState<Product>();
  const searchLabel = session.has("orders") ? "Buscar en la carta" : "Buscar en el catálogo";
  const words = plain(search.trim());

  const visible = useMemo(() => {
    const has = (p: Product) =>
      words
        .split(/\s+/)
        .every((w) =>
          plain([p.name, p.description, ...p.tags, ...p.ingredients].join(" ")).includes(w),
        );
    return (menu.data ?? [])
      .map((c) => ({ ...c, products: words ? c.products.filter(has) : c.products }))
      .filter((c) => c.products.length > 0);
  }, [menu.data, words]);

  // Qué se busca en la carta, y sobre todo qué no se encuentra.
  const found = menu.data && visible.length > 0;
  useEffect(() => {
    if (words.length < 3 || found === undefined) return;
    const timer = setTimeout(() => session.demand(found ? "search" : "search_empty", words), 1500);
    return () => clearTimeout(timer);
  }, [session, words, found]);

  if (menu.error && !menu.data) return <LoadError error={menu.error} retry={menu.reload} />;
  if (!menu.data)
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-72" />
        ))}
      </div>
    );
  if (menu.data.length === 0)
    return session.manyPlaces ? (
      <Empty title={`Todavía no hay carta en ${session.place.name}`}>
        <Button variant="secondary" onClick={() => session.ask("place")}>
          Ver otro local
        </Button>
      </Empty>
    ) : (
      <Empty title="Todavía estamos preparando esto">Vuelve pronto.</Empty>
    );

  // Con pocos productos se ven todos de una pasada: no hace falta buscar.
  const many = menu.data.reduce((n, c) => n + c.products.length, 0) >= MANY;
  const card = {
    session,
    ratings: ratings.data,
    onChoose: setChoosing,
    onOpen: setOpen,
    on3d: (p: Product) => {
      session.demand("product", p.name);
      setIn3d(p);
    },
  };
  return (
    <MotionProvider motion={session.site.theme.motion}>
      <div className="grid grid-cols-1 gap-5">
        {many && (
          <label className="relative">
            <span className="sr-only">{searchLabel}</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-1/2 size-5.5 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchLabel}
              className="min-h-12 w-full rounded-none border-b-2 border-ink/25 bg-transparent pl-9 pr-12 text-[1.05rem] placeholder:text-muted focus-visible:border-primary focus-visible:outline-0 [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                aria-label="Borrar búsqueda"
                onClick={() => setSearch("")}
                className="absolute right-1 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            )}
          </label>
        )}
        {!words && visible.length > 1 && <CategoryNav categories={visible} />}
        {visible.length === 0 && words && (
          <Empty title="No encontramos eso">
            Prueba con otra palabra{session.manyPlaces && " o mira la carta de otro local"}.
          </Empty>
        )}
        {visible.length === 0 && !words && (
          <Empty title={`Hoy no hay nada en ${session.place.name}`}>Elige otro local.</Empty>
        )}
        <div className="grid grid-cols-1 gap-12">
          {visible.map((c) => (
            <CategorySection key={c.category_id} category={c} {...card} />
          ))}
        </div>
      </div>
      <DishSheet
        product={open}
        session={session}
        ratings={ratings.data}
        onChoose={setChoosing}
        on3d={card.on3d}
        onClose={() => setOpen(undefined)}
      />
      <OptionsSheet session={session} product={choosing} onClose={() => setChoosing(undefined)} />
      <ThreeSheet product={in3d} onClose={() => setIn3d(undefined)} />
    </MotionProvider>
  );
}

function CategorySection({
  category,
  onOpen,
  ...card
}: { category: MenuCategory; onOpen: (p: Product) => void } & Omit<
  Parameters<typeof PhotoCard>[0],
  "product"
>) {
  const wide = useWide();
  const photos = category.products.filter((p) => p.image_url);
  const rows = category.products.filter((p) => !p.image_url);
  const id = categoryId(category);
  const dish = { session: card.session, onChoose: card.onChoose, onOpen };
  return (
    <section
      id={id}
      aria-labelledby={`${id}-t`}
      className="scroll-mt-[calc(var(--shell-header,0rem)+3.5rem)]"
    >
      <h3 id={`${id}-t`} className="text-[clamp(2.1rem,10vw,3.25rem)] leading-[0.98]">
        <Words>{category.name}</Words>
      </h3>
      {category.description && (
        <p className="mt-2 max-w-prose text-muted">{category.description}</p>
      )}
      {wide ? (
        <>
          {photos.length > 0 && (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2">
              {photos.map((p, i) => (
                <li key={p.product_id} className="min-w-0">
                  <Reveal index={i} className="h-full">
                    <PhotoCard product={p} {...card} />
                  </Reveal>
                </li>
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <ul className="mt-3 divide-y divide-line">
              {rows.map((p) => (
                <Row key={p.product_id} product={p} {...card} />
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          {photos.length > 0 && (
            <ul className="-mx-4 mt-4 grid grid-cols-1 gap-1.5">
              {photos.map((p) => (
                <DishPhoto
                  key={p.product_id}
                  product={p}
                  rating={card.ratings?.find((r) => r.product_id === p.product_id)}
                  {...dish}
                />
              ))}
            </ul>
          )}
          {rows.length > 0 && (
            <ul className={photos.length ? undefined : "mt-3 border-t border-line"}>
              {rows.map((p) => (
                <DishRow key={p.product_id} product={p} {...dish} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

const wideScreen = matchMedia("(min-width: 640px)");
const useWide = () =>
  useSyncExternalStore(
    (cb) => {
      wideScreen.addEventListener("change", cb);
      return () => wideScreen.removeEventListener("change", cb);
    },
    () => wideScreen.matches,
  );
