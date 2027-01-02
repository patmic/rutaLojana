/**
 * Encuentra el camino por las calles de Loja, a pie o en vehículo, dentro del mismo teléfono:
 * la ubicación de la persona no sale de ahí. En vehículo respeta el sentido de las calles y los
 * giros prohibidos que están en OpenStreetMap.
 */
import { bearingOf, lengthOf, metersBetween, pointAt, turn, type LngLat } from "./line";

export type Travel = "foot" | "car";

/** Lo que escribe `herramientas/trazar-calles.mjs`. Las posiciones van en cienmilésimas de grado. */
export interface StreetData {
  origin: LngLat;
  names: string[];
  points: number[];
  /** [cruce, cruce, permisos, velocidad, nombre, ...puntos intermedios] */
  edges: number[][];
  /** Giros prohibidos: [tramo del que se viene, tramo al que no se puede seguir] */
  bans: [number, number][];
}

export type Move =
  "start" | "left" | "slight-left" | "right" | "slight-right" | "back" | "round" | "arrive";
export interface Step {
  move: Move;
  /** Calle por la que se sigue. Vacío si no tiene nombre. */
  street: string;
  /** Metros desde el inicio del camino. */
  at: number;
  /** En un redondel, qué salida se toma. */
  exit?: number;
}
export interface Way {
  line: LngLat[];
  meters: number;
  seconds: number;
  steps: Step[];
}

const FOOT = 1;
const AHEAD = 2;
const BACK = 4;
const ROUND = 8;
const STEPS = 16;
/** A paso tranquilo, 4,5 km por hora. */
export const WALK_SPEED = 1.25;
/** Lo que se avanza en la ciudad, contando semáforos, en metros por segundo. */
const SPEED = [32, 27, 24, 19, 12].map((kmh) => kmh / 3.6);
/** Más lejos que esto de una calle conocida, no se puede guiar. */
const TOO_FAR = 700;

interface Edge {
  a: number;
  b: number;
  flags: number;
  name: string;
  line: LngLat[];
  meters: number;
  speed: number;
}
interface Spot {
  edge: number;
  /** Metros desde el inicio del tramo. */
  along: number;
  away: number;
}

/** Los mejores primero. */
class Queue {
  private items: [cost: number, state: number][] = [];
  push(cost: number, state: number) {
    const h = this.items;
    let i = h.push([cost, state]) - 1;
    while (i) {
      const up = (i - 1) >> 1;
      if (h[up]![0] <= h[i]![0]) break;
      [h[up], h[i]] = [h[i]!, h[up]!];
      i = up;
    }
  }
  pop() {
    const h = this.items;
    const top = h[0];
    const last = h.pop();
    if (!h.length || !last) return top;
    h[0] = last;
    for (let i = 0; ;) {
      let next = i * 2 + 1;
      if (next >= h.length) return top;
      if (next + 1 < h.length && h[next + 1]![0] < h[next]![0]) next++;
      if (h[i]![0] <= h[next]![0]) return top;
      [h[next], h[i]] = [h[i]!, h[next]!];
      i = next;
    }
  }
}

/** El pedazo de una línea entre dos distancias medidas desde su inicio. */
export function cut(line: LngLat[], from: number, to: number): LngLat[] {
  const total = lengthOf(line);
  if (!total) return line;
  const part = [pointAt(line, from / total)];
  let gone = 0;
  for (let i = 1; i < line.length - 1; i++) {
    gone += metersBetween(line[i - 1]!, line[i]!);
    if (gone > from && gone < to) part.push(line[i]!);
  }
  part.push(pointAt(line, to / total));
  return part;
}

/** El lugar de una línea más cercano a un punto, y a cuántos metros de su inicio está. */
export function nearest(line: LngLat[], p: LngLat) {
  const k = Math.cos((p[1] * Math.PI) / 180);
  let best = { along: 0, away: Infinity };
  let gone = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const x = (b[0] - a[0]) * k;
    const y = b[1] - a[1];
    const size = x * x + y * y;
    const t = size
      ? Math.min(1, Math.max(0, ((p[0] - a[0]) * k * x + (p[1] - a[1]) * y) / size))
      : 0;
    const away = metersBetween(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    const step = metersBetween(a, b);
    if (away < best.away) best = { along: gone + step * t, away };
    gone += step;
  }
  return best;
}

export class Streets {
  private readonly edges: Edge[];
  /** Por cada cruce, lo que sale de él. Un estado es un tramo con su sentido: tramo * 2 + sentido. */
  private readonly out: number[][];
  private readonly bans = new Map<number, Set<number>>();

  constructor(data: StreetData) {
    const [west, south] = data.origin;
    const at = (x: number, y: number): LngLat => [west + x / 1e5, south + y / 1e5];
    const node = (i: number) => at(data.points[i * 2]!, data.points[i * 2 + 1]!);
    this.out = Array.from({ length: data.points.length / 2 }, () => []);
    this.edges = data.edges.map(([a, b, flags, speed, name, ...inner], i) => {
      const line = [node(a!)];
      for (let j = 0; j < inner.length; j += 2) line.push(at(inner[j]!, inner[j + 1]!));
      line.push(node(b!));
      this.out[a!]!.push(i * 2);
      this.out[b!]!.push(i * 2 + 1);
      return {
        a: a!,
        b: b!,
        flags: flags!,
        name: data.names[name!]!,
        line,
        meters: lengthOf(line),
        speed: SPEED[speed!]!,
      };
    });
    for (const [from, to] of data.bans)
      this.bans.set(from, (this.bans.get(from) ?? new Set()).add(to));
  }

  private allowed(state: number, by: Travel) {
    const { flags } = this.edges[state >> 1]!;
    return !!(flags & (by === "foot" ? FOOT : state & 1 ? BACK : AHEAD));
  }
  private end(state: number) {
    const e = this.edges[state >> 1]!;
    return state & 1 ? e.a : e.b;
  }
  /** Segundos que toma avanzar por un tramo. */
  private time(edge: Edge, meters: number, by: Travel) {
    if (by === "car") return meters / edge.speed;
    return (meters / WALK_SPEED) * (edge.flags & STEPS ? 1.6 : 1);
  }
  private lineOf(state: number, from = 0, to = this.edges[state >> 1]!.meters) {
    const { line } = this.edges[state >> 1]!;
    return cut(state & 1 ? [...line].reverse() : line, from, to);
  }
  /** Cuánto se gira al pasar de un tramo a otro. */
  private angle(from: number, to: number) {
    const a = this.edges[from >> 1]!.meters;
    const before = this.lineOf(from, Math.max(0, a - 14));
    const after = this.lineOf(to, 0, Math.min(14, this.edges[to >> 1]!.meters));
    return turn(bearingOf(before[0]!, before.at(-1)!), bearingOf(after[0]!, after.at(-1)!));
  }
  /** Por dónde se puede seguir. Dar la vuelta solo si la calle no tiene salida. */
  private exits(state: number, by: Travel) {
    const banned = by === "car" ? this.bans.get(state >> 1) : undefined;
    const all = this.out[this.end(state)]!.filter((s) => this.allowed(s, by));
    const on = all.filter((s) => s !== (state ^ 1) && !banned?.has(s >> 1));
    return on.length ? on : all.filter((s) => s === (state ^ 1));
  }

  private snap(p: LngLat, by: Travel): Spot | undefined {
    const mask = by === "foot" ? FOOT : AHEAD | BACK;
    const reach = TOO_FAR / 111_320;
    let best: Spot | undefined;
    this.edges.forEach((e, edge) => {
      if (!(e.flags & mask)) return;
      // Lo que está claramente más lejos que lo encontrado no se mide.
      const limit = best ? best.away / 111_320 : reach;
      if (
        e.line.every((q) => q[1] > p[1] + limit) ||
        e.line.every((q) => q[1] < p[1] - limit) ||
        e.line.every((q) => q[0] > p[0] + limit * 1.01) ||
        e.line.every((q) => q[0] < p[0] - limit * 1.01)
      )
        return;
      const near = nearest(e.line, p);
      if (near.away < (best?.away ?? TOO_FAR)) best = { edge, ...near };
    });
    return best;
  }

  /** El camino más rápido. `heading` es hacia dónde se mueve ya: evita pedir una vuelta en U. */
  find(from: LngLat, to: LngLat, by: Travel, heading?: number): Way | null {
    const a = this.snap(from, by);
    const b = this.snap(to, by);
    if (!a || !b) return null;
    const first = this.edges[a.edge]!;
    const last = this.edges[b.edge]!;
    const queue = new Queue();
    const cost = new Map<number, number>();
    const came = new Map<number, number>();
    let best = { cost: Infinity, from: -1, to: -1 };
    /** Lo recorrido dentro de un tramo, visto en el sentido en que se lo toma. */
    const inside = (state: number, spot: Spot, edge: Edge) =>
      state & 1 ? edge.meters - spot.along : spot.along;

    for (const state of [a.edge * 2, a.edge * 2 + 1]) {
      if (!this.allowed(state, by)) continue;
      const at = inside(state, a, first);
      let extra = 0;
      if (heading !== undefined) {
        const ahead = this.lineOf(state, at, Math.min(first.meters, at + 14));
        const off = Math.abs(turn(heading, bearingOf(ahead[0]!, ahead.at(-1)!)));
        if (off > 100) extra = by === "car" ? 45 : 8;
      }
      if (b.edge === a.edge) {
        const there = inside(state, b, last);
        const c = this.time(first, there - at, by) + extra;
        if (there >= at && c < best.cost) best = { cost: c, from: -1, to: state };
      }
      const c = this.time(first, first.meters - at, by) + extra;
      cost.set(state, c);
      queue.push(c, state);
    }

    const done = new Set<number>();
    for (let top = queue.pop(); top; top = queue.pop()) {
      const [now, state] = top;
      if (now >= best.cost) break;
      if (done.has(state)) continue;
      done.add(state);
      for (const next of this.exits(state, by)) {
        const edge = this.edges[next >> 1]!;
        const spin = next === (state ^ 1) ? 180 : this.angle(state, next);
        // Girar toma tiempo, y en vehículo más aún a la izquierda.
        const bend =
          by === "foot"
            ? Math.abs(spin) > 45
              ? 2
              : 0
            : 2 + (spin < -45 ? 8 : spin > 45 ? 3 : 0) + (Math.abs(spin) > 150 ? 25 : 0);
        if (next >> 1 === b.edge) {
          const c = now + bend + this.time(edge, inside(next, b, last), by);
          if (c < best.cost) best = { cost: c, from: state, to: next };
        }
        const c = now + bend + this.time(edge, edge.meters, by);
        if (c >= (cost.get(next) ?? Infinity)) continue;
        cost.set(next, c);
        came.set(next, state);
        queue.push(c, next);
      }
    }
    if (best.to < 0) return null;

    const path = [best.to];
    for (let s: number | undefined = best.from; s !== undefined && s >= 0; s = came.get(s))
      path.unshift(s);
    const parts = path.map((state, i) =>
      this.lineOf(
        state,
        i === 0 ? inside(state, a, first) : 0,
        i === path.length - 1 ? inside(state, b, last) : undefined,
      ),
    );
    const line = [from, ...parts.flat(), to].filter(
      (p, i, all) => !i || metersBetween(p, all[i - 1]!) > 0.3,
    );
    return {
      line,
      meters: lengthOf(line),
      seconds: best.cost,
      steps: this.stepsOf(path, parts, metersBetween(from, parts[0]![0]!), lengthOf(line), by),
    };
  }

  private stepsOf(path: number[], parts: LngLat[][], lead: number, total: number, by: Travel) {
    const edge = (i: number) => this.edges[path[i]! >> 1]!;
    const round = (i: number) => by === "car" && !!(edge(i).flags & ROUND);
    const steps: Step[] = [{ move: "start", street: edge(0).name, at: 0 }];
    let at = lead;
    for (let i = 0; i < path.length - 1; i++) {
      at += lengthOf(parts[i]!);
      if (round(i + 1) && !round(i)) {
        let out = i + 1;
        let exit = 0;
        while (out < path.length && round(out)) {
          const ways = this.exits(path[out]!, by);
          if (ways.some((s) => !(this.edges[s >> 1]!.flags & ROUND))) exit++;
          out++;
        }
        if (out < path.length) steps.push({ move: "round", street: edge(out).name, at, exit });
        continue;
      }
      if (round(i)) continue;
      const choices = this.exits(path[i]!, by);
      const back = path[i + 1] === (path[i]! ^ 1);
      const spin = back ? 180 : this.angle(path[i]!, path[i + 1]!);
      const size = Math.abs(spin);
      // Seguir la curva de la misma calle no es girar.
      if (!back && (size < 30 || choices.length < 2)) continue;
      const side = spin < 0 ? "left" : "right";
      steps.push({
        move: size > 150 ? "back" : size < 55 ? `slight-${side}` : side,
        street: edge(i + 1).name,
        at,
      });
    }
    steps.push({ move: "arrive", street: "", at: total });
    return steps;
  }
}
