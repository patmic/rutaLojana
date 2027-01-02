import { Button, useReadOnly } from "@localidad/design-system";
import { PointPicker } from "@localidad/map-kit/picker";

/** Un toque en el mapa ubica el negocio; el marcador también se arrastra. */
export function LocationPicker({
  latitude,
  longitude,
  onChange,
}: {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
}) {
  const readOnly = useReadOnly();
  const point = latitude !== null && longitude !== null ? { latitude, longitude } : null;
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">Ubicación en el mapa</p>
      <PointPicker
        disabled={readOnly}
        value={point}
        onChange={(p) => onChange(p.latitude, p.longitude)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">
          {point
            ? `${latitude}, ${longitude}`
            : readOnly
              ? "Sin ubicación."
              : "Toca el mapa para marcar el lugar."}
        </span>
        {point && (
          <Button variant="ghost" size="sm" onClick={() => onChange(null, null)}>
            Quitar del mapa
          </Button>
        )}
      </div>
    </div>
  );
}
