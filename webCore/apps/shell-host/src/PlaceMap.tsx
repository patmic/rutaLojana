import { runtimeConfig } from "@localidad/api-sdk";
import { CityMap, metersBetween, type MapPin } from "@localidad/map-kit";
import { isLite, type Place } from "@localidad/site-kit";
import { MapPin as Pin, UserRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

const ME = "yo";
const PADDING = { top: 56, bottom: 16, left: 16, right: 16 };

/** Solo los locales de este negocio y dónde está la persona. */
export default function PlaceMap({
  places,
  selected,
  color,
  onSelect,
  onAway,
}: {
  places: Place[];
  selected: string | null;
  color: string;
  onSelect: (id: string | null) => void;
  /** Metros en línea recta hasta cada local. */
  onAway: (meters: Record<string, number>) => void;
}) {
  const [me, setMe] = useState<{ latitude: number; longitude: number }>();
  const [note, setNote] = useState("Buscando dónde estás…");

  useEffect(() => {
    let live = true;
    const fail = () => live && setNote("Sin tu ubicación, solo se ven los locales.");
    if (!navigator.geolocation) return void fail();
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!live) return;
        setMe({ latitude: coords.latitude, longitude: coords.longitude });
        setNote("");
        onAway(
          Object.fromEntries(
            places.flatMap((p) =>
              p.latitude === null || p.longitude === null
                ? []
                : [
                    [
                      p.id ?? "",
                      metersBetween([coords.longitude, coords.latitude], [p.longitude, p.latitude]),
                    ],
                  ],
            ),
          ),
        );
      },
      fail,
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
    return () => {
      live = false;
    };
  }, []);

  const pins = useMemo<MapPin[]>(
    () => [
      ...places.flatMap((p) =>
        p.latitude === null || p.longitude === null
          ? []
          : [
              {
                id: p.id ?? "",
                latitude: p.latitude,
                longitude: p.longitude,
                label: p.name,
                color,
                icon: <Pin />,
              },
            ],
      ),
      ...(me ? [{ ...me, id: ME, label: "Tú", color: "#1a73e8", icon: <UserRound /> }] : []),
    ],
    [places, color, me],
  );
  return (
    <div className="grid gap-1.5">
      <div className="relative h-[42svh] min-h-64 overflow-hidden rounded-card">
        <CityMap
          flat={isLite()}
          tiles={runtimeConfig().portalUrl}
          pins={pins}
          still
          selected={selected ?? ""}
          onSelect={(id) => id !== ME && onSelect(id || null)}
          tone="day"
          padding={PADDING}
        />
      </div>
      {note && (
        <p role="status" className="text-sm text-muted">
          {note}
        </p>
      )}
    </div>
  );
}
