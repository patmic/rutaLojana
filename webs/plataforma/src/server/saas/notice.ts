/** What a visitor sees when there is no page to show: it does not exist, it is paused or its demo ended. */
import type { Live } from './live';

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function notice(live: Live | undefined): Response {
  const [status, title, text] = !live
    ? [404, 'No encontramos esta página', 'Revisa que el enlace esté completo.']
    : live.view === 'pausa'
      ? [503, live.tenant.name, 'Esta página está en pausa. Vuelve a visitarla pronto.']
      : [410, live.tenant.name, 'Esta demostración ya terminó.'];
  return new Response(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title as string)}</title>
<style>body{margin:0;min-height:100svh;display:grid;place-content:center;padding:24px;text-align:center;font:18px/1.5 system-ui,sans-serif;color:#1d2321;background:#f6f7f6}h1{margin:0 0 8px;font-size:28px;line-height:1.2;text-wrap:balance}p{margin:0;color:#4d5753}</style>
<h1>${escape(title as string)}</h1><p>${text}</p></html>`,
    { status: status as number, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
}
