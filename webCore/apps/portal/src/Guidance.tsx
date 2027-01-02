import { cx } from "@localidad/design-system";
import type { Move, Travel } from "@localidad/map-kit";
import {
  ArrowUp,
  Car,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Footprints,
  LoaderCircle,
  LocateOff,
  MapPin,
  MoveUpLeft,
  MoveUpRight,
  RotateCw,
  Undo2,
  Volume2,
  VolumeX,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { say, type Guidance } from "./useGuide";
import { byText, metersText, timeText } from "./walk";

const moves: Record<Move, LucideIcon> = {
  start: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  "slight-left": MoveUpLeft,
  "slight-right": MoveUpRight,
  back: Undo2,
  round: RotateCw,
  arrive: Flag,
};

const modes: { by: Travel; label: string; icon: LucideIcon }[] = [
  { by: "foot", label: "Ir a pie", icon: Footprints },
  { by: "car", label: "Ir en vehículo", icon: Car },
];

/** A pie o en vehículo: cambia el camino y los tiempos de la ruta. */
export function ModeSwitch({
  by,
  onBy,
  className,
}: {
  by: Travel;
  onBy: (by: Travel) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Cómo vas"
      className={cx(
        "pointer-events-auto grid w-fit overflow-hidden rounded-full bg-surface text-ink shadow-float",
        className,
      )}
    >
      {modes.map(({ by: mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          aria-label={label}
          aria-pressed={by === mode}
          title={label}
          onClick={() => onBy(mode)}
          className={cx(
            "press grid size-11 place-items-center transition-colors duration-200 lg:size-12",
            by === mode && "bg-primary text-on-primary",
          )}
        >
          <Icon aria-hidden="true" className="size-5.5 lg:size-5" />
        </button>
      ))}
    </div>
  );
}

const card =
  "pointer-events-auto flex items-center gap-2.5 rounded-[1.4rem] bg-[#17203a] p-2 text-white shadow-float transition-opacity duration-200 starting:opacity-0";
const round = "press grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10";

function Line({
  icon: Icon,
  title,
  detail,
  spin,
  children,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  spin?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10">
        <Icon
          aria-hidden="true"
          className={cx("size-6.5", spin && "animate-spin motion-reduce:animate-none")}
        />
      </span>
      <div className="min-w-0 flex-1 py-0.5 leading-tight">
        <p aria-live="polite" className="line-clamp-2 text-[1.05rem] font-semibold leading-snug">
          {title}
        </p>
        {detail && <p className="truncate text-sm text-white/80">{detail}</p>}
      </div>
      {children}
    </>
  );
}

/** Por dónde seguir, desde donde está la persona hasta la parada. */
export function GuideCard({
  guidance: g,
  stop,
  by,
  voice,
  onVoice,
  onRetry,
  className,
}: {
  guidance: Guidance;
  /** Nombre de la parada a la que va. */
  stop: string;
  by: Travel;
  /** Sin valor, el teléfono no sabe hablar. */
  voice?: boolean;
  onVoice: (on: boolean) => void;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <section aria-label="Cómo llegar a la parada" className={cx(card, className)}>
      {g.state === "on" ? (
        <Line
          icon={moves[g.step.move]}
          title={
            g.step.move === "arrive"
              ? `Sigue ${metersText(g.until)} hasta ${stop}`
              : `En ${metersText(g.until)}, ${lower(say(g.step))}`
          }
          detail={`${timeText(g.seconds)} ${byText[by]}, faltan ${metersText(g.meters)}`}
        />
      ) : g.state === "there" ? (
        <Line icon={MapPin} title={`Llegaste a ${stop}`} detail="Toca Siguiente para continuar" />
      ) : g.state === "looking" ? (
        <Line icon={LoaderCircle} spin title="Buscando dónde estás" detail={`Hacia ${stop}`} />
      ) : g.state === "vague" ? (
        <Line
          icon={LocateOff}
          title="Tu ubicación todavía no es exacta"
          detail="Al aire libre se ubica mejor"
        />
      ) : g.state === "far" ? (
        <Line
          icon={LocateOff}
          title="Estás lejos de la ruta"
          detail="Te guiamos al llegar a Loja"
        />
      ) : (
        <Line icon={LocateOff} title="Permite tu ubicación para guiarte" detail="No se guarda">
          <button
            type="button"
            onClick={onRetry}
            className="press min-h-11 shrink-0 rounded-full bg-white/10 px-4 font-semibold"
          >
            Permitir
          </button>
        </Line>
      )}
      {g.state === "on" && voice !== undefined && (
        <button
          type="button"
          aria-pressed={voice}
          aria-label={voice ? "Silenciar las indicaciones" : "Escuchar las indicaciones"}
          onClick={() => onVoice(!voice)}
          className={round}
        >
          {voice ? (
            <Volume2 aria-hidden="true" className="size-6" />
          ) : (
            <VolumeX aria-hidden="true" className="size-6 opacity-80" />
          )}
        </button>
      )}
    </section>
  );
}
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);

/** La ruta que quedó empezada en otro equipo. */
export function ResumeCard({
  route,
  at,
  total,
  onResume,
  onDismiss,
  className,
}: {
  route: string;
  at: number;
  total: number;
  onResume: () => void;
  onDismiss: () => void;
  className?: string;
}) {
  return (
    <section aria-label="Ruta empezada" className={cx(card, "pl-4", className)}>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-[1.05rem] font-semibold">Tienes una ruta empezada</p>
        <p className="truncate text-sm text-white/80">
          {route}, parada {at} de {total}
        </p>
      </div>
      <button
        type="button"
        onClick={onResume}
        className="press min-h-11 shrink-0 rounded-full bg-[#d23d1f] px-4 font-semibold"
      >
        Continuar
      </button>
      <button type="button" aria-label="No continuar" onClick={onDismiss} className={round}>
        <X aria-hidden="true" className="size-5" />
      </button>
    </section>
  );
}
