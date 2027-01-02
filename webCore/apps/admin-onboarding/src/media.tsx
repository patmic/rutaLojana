import {
  assetUrl,
  smallUrl,
  type ApiClient,
  type MediaFile,
  type MediaKind,
} from "@localidad/api-sdk";
import {
  Button,
  buttonClass,
  cx,
  Empty,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  Spinner,
  useAction,
  useAsync,
  useReadOnly,
} from "@localidad/design-system";
import { Box, ImagePlus, Rotate3d } from "lucide-react";
import { useState } from "react";
import { DeleteButton } from "./shared";

const kinds: Record<MediaKind, { accept: string; add: string; help: string }> = {
  photo: { accept: "image/jpeg,image/png,image/webp", add: "Subir foto", help: "" },
  model: {
    accept: ".glb,model/gltf-binary",
    add: "Subir modelo 3D",
    help: "Archivo .glb, hasta 25 MB. Se hace con una app de escaneo desde el celular.",
  },
  panorama: {
    accept: "image/jpeg,image/png,image/webp",
    add: "Subir foto de 360",
    help: "La foto completa mide el doble de ancho que de alto.",
  },
};
/** Lado más largo antes de subir: una foto de 12 MB viaja en segundos. */
const maxSide: Partial<Record<MediaKind, number>> = { photo: 2000, panorama: 6000 };

async function shrink(file: File, side?: number): Promise<Blob> {
  if (!side || !file.type.startsWith("image/")) return file;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = side / Math.max(image.width, image.height);
    if (scale >= 1 && file.size < 1.5e6) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * Math.min(scale, 1));
    canvas.height = Math.round(image.height * Math.min(scale, 1));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.88),
    );
  } catch {
    // El servidor vuelve a revisar el archivo y explica qué falló.
    return file;
  }
}

/** Elige una foto, un modelo 3D o una foto de 360: nueva o de las ya subidas. */
export function MediaField({
  client,
  kind,
  label,
  value,
  onChange,
}: {
  client: ApiClient;
  kind: MediaKind;
  label: string;
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const [picking, setPicking] = useState(false);
  const { busy, error, run } = useAction();
  const { accept, add, help } = kinds[kind];
  const readOnly = useReadOnly();
  const upload = (file?: File) => {
    if (!file) return;
    void run(async () => {
      const saved = await client.uploadNew("/api/media", await shrink(file, maxSide[kind]), {
        query: { kind, title: file.name.slice(0, 120) },
      });
      onChange(saved.url);
    });
  };
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">{label}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Preview url={value} kind={kind} />
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <label
              className={buttonClass(
                "secondary",
                "sm",
                "cursor-pointer has-focus-visible:outline-3 has-disabled:opacity-60",
              )}
            >
              {busy ? <Spinner /> : <ImagePlus aria-hidden="true" className="size-5" />}
              {busy ? "Subiendo…" : value ? "Cambiar" : add}
              <input
                type="file"
                accept={accept}
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setPicking(true)}>
            Ya subidas
          </Button>
          {value && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => onChange(null)}>
              Quitar
            </Button>
          )}
        </div>
      </div>
      {help && <p className="text-sm text-muted">{help}</p>}
      {error && <Notice tone="bad">{error}</Notice>}
      <Sheet open={picking} title="Archivos ya subidos" onClose={() => setPicking(false)} wide>
        {picking && (
          <Library
            client={client}
            kind={kind}
            onPick={(f) => {
              onChange(f.url);
              setPicking(false);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function Preview({ url, kind }: { url: string | null; kind: MediaKind }) {
  const box = cx(
    "h-20 shrink-0 rounded-control bg-ink/5 object-cover",
    kind === "panorama" ? "w-40" : "w-24",
  );
  if (url && kind !== "model") return <img src={smallUrl(url)} alt="" className={box} />;
  const Icon = kind === "model" ? Box : kind === "panorama" ? Rotate3d : ImagePlus;
  return (
    <span aria-hidden="true" className={cx(box, "grid place-items-center text-muted")}>
      <Icon className={cx("size-7", url && "text-primary")} />
    </span>
  );
}

const mb = (n: number) => `${(n / 1_048_576).toFixed(n < 10_485_760 ? 1 : 0)} MB`;

function Library({
  client,
  kind,
  onPick,
}: {
  client: ApiClient;
  kind: MediaKind;
  onPick: (f: MediaFile) => void;
}) {
  const library = useAsync(() => client.get("/api/media"), [client]);
  const { busy, error, run } = useAction();
  if (library.error && !library.data)
    return <LoadError error={library.error} retry={library.reload} />;
  if (!library.data) return <Skeleton className="h-40" />;
  const files = library.data.files.filter((f) => f.kind === kind);
  return (
    <div className="grid gap-4">
      <p className="text-muted">
        Usas {mb(library.data.used_bytes)} de {mb(library.data.limit_bytes)}.
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      {files.length === 0 && <Empty title="Todavía no has subido ninguno" />}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {files.map((f) => (
          <li key={f.file_id} className="grid content-start gap-1">
            <button
              type="button"
              onClick={() => onPick(f)}
              className="overflow-hidden rounded-control border border-line transition-transform duration-150 ease-ui active:scale-[0.97]"
            >
              {f.small_url ? (
                <img
                  src={assetUrl(f.small_url)}
                  alt={f.title}
                  loading="lazy"
                  className="aspect-4/3 w-full object-cover"
                />
              ) : (
                <span className="grid aspect-4/3 place-items-center gap-1 bg-ink/5 p-2">
                  <Box aria-hidden="true" className="size-8" />
                </span>
              )}
            </button>
            <p className="truncate text-sm" title={f.title}>
              {f.title}
            </p>
            <DeleteButton
              busy={busy}
              onDelete={() =>
                void run(async () => {
                  await client.delete("/api/media/{id}", { params: { id: f.file_id } });
                  await library.reload();
                })
              }
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
