import type { Sede } from '../kit/tipos';

export interface Parada {
  slug: string;
  nombre: string;
  rubro: string;
  lujo: boolean;
  color: string;
  tinta: string;
  web: string;
  pedidos: boolean;
  visita: { muestra: string; confirma: string; ofrece: string };
  sedes: Sede[];
  salida: number;
  num: number;
}
export interface Salida {
  nombre: string;
  metros: number;
  tramos: [number, number][][];
}
export interface Datos {
  paradas: Parada[];
  salidas: Salida[];
  metros: number[][];
}

export type Estado = '' | 'visitado' | 'volver' | 'confirmado';
/** What the walk leaves written about one business. `t` is when it changed: the newest one wins between devices. */
export interface Nota {
  e: Estado;
  dueno: string;
  dia: string;
  hora: string;
  nota: string;
  t: number;
}
export type Notas = Record<string, Nota>;
