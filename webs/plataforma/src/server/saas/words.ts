/** How the console names states, plans and dates. */
import type { Plan, Standing, Status } from './business.ts';

export const STATUS: Record<Status, { label: string; tone: string }> = {
  demo: { label: 'Demo', tone: '' },
  activo: { label: 'Activo', tone: 'tag--go' },
  suspendido: { label: 'Suspendido', tone: 'tag--bad' },
};
export const PLAN: Record<Plan, string> = { basico: 'Básico', visual: 'Visual', premium: 'Premium' };
export const PLAN_HINT: Record<Plan, string> = { basico: 'sin 3D ni recorrido', visual: 'con 3D', premium: 'con 3D y recorrido 360°' };
export const ACCOUNT: Record<Standing, { label: string; tone: string }> = {
  'al-dia': { label: 'Al día', tone: 'tag--go' },
  'por-vencer': { label: 'Por vencer', tone: 'tag--warn' },
  vencido: { label: 'Vencido', tone: 'tag--bad' },
  'sin-pagos': { label: 'Sin pagos', tone: 'tag--warn' },
};
const format = new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
/** "2027-01-24" -> "24 ene 2027". */
export const day = (date: string) => format.format(new Date(`${date}T00:00:00Z`));
