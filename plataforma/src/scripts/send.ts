/** JSON requests of the private pages. Never throws: a dropped connection is an answer like any other. */
export interface Reply { ok: boolean; status: number; data: Record<string, any> }

export async function send(path: string, body: unknown, method = 'POST'): Promise<Reply> {
  const raw = body instanceof Blob;
  try {
    const res = await fetch(path, { method, headers: { 'content-type': raw ? body.type : 'application/json' }, body: raw ? body : JSON.stringify(body) });
    const data = await res.json().catch(() => ({ error: 'Algo falló de nuestro lado. Inténtalo otra vez.' }));
    if (res.status === 401 && !path.endsWith('/entrar/')) location.href = '/panel/';
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'No hay conexión. Revisa tu internet e inténtalo otra vez.' } };
  }
}

/**
 * Every <form data-api="/api/..."> sends its fields as JSON and shows its own error. On success it goes
 * to the path of the answer, or hands the answer to `done`.
 */
export function wireForms(done?: (form: HTMLFormElement, data: Record<string, any>) => void): void {
  document.querySelectorAll<HTMLFormElement>('form[data-api]').forEach((form) => {
    const err = form.querySelector<HTMLElement>('.err');
    const button = form.querySelector<HTMLButtonElement>('button:not([type="button"])');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (button?.getAttribute('aria-busy') === 'true') return;
      if (form.dataset.confirm && !confirm(form.dataset.confirm)) return;
      button?.setAttribute('aria-busy', 'true');
      if (err) err.hidden = true;
      const r = await send(form.dataset.api!, Object.fromEntries(new FormData(form)));
      if (r.ok && r.data.path) return void (location.href = r.data.path);
      button?.removeAttribute('aria-busy');
      if (r.ok) return done?.(form, r.data);
      if (err) { err.textContent = r.data.error; err.hidden = false; } else alert(r.data.error);
    });
  });
}

/** Like send, for a big file: says how much has gone up, because with mobile data it takes a while. */
export const upload = (path: string, file: Blob, progress: (percent: number) => void): Promise<Reply> => new Promise((done) => {
  const x = new XMLHttpRequest();
  x.open('POST', path);
  x.setRequestHeader('content-type', file.type);
  x.upload.addEventListener('progress', (e) => { if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100)); });
  x.addEventListener('load', () => {
    if (x.status === 401) location.href = '/panel/';
    let data: Record<string, any> = { error: x.status === 413 ? 'Ese archivo pesa demasiado.' : 'Algo falló de nuestro lado. Inténtalo otra vez.' };
    try { data = JSON.parse(x.responseText); } catch { /* the message above stands */ }
    done({ ok: x.status >= 200 && x.status < 300, status: x.status, data });
  });
  x.addEventListener('error', () => done({ ok: false, status: 0, data: { error: 'Se cortó la conexión. Revisa tu internet e inténtalo otra vez.' } }));
  x.send(file);
});
