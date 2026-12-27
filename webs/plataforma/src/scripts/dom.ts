/** Builds elements without HTML strings, so what an owner types is always text and never markup. */
type Child = Node | string | false | null | undefined;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && !k.startsWith('aria') && k !== 'list') (el as unknown as Props)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => c !== false && c !== null && c !== undefined));
  return el;
}

export function icon(name: string): SVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/** A full-screen sheet on a phone, a side panel on a computer. Removed once closed. */
export function sheet(title: string, body: Child[], foot: Child[], wide = false): HTMLDialogElement {
  const dialog = h('dialog', { className: wide ? 'is-wide' : '', 'aria-label': title },
    h('div', { className: 'sheet' },
      h('header', { className: 'sheet__head' }, h('h2', {}, title), h('button', { type: 'button', className: 'icon', 'aria-label': 'Cerrar', onclick: () => dialog.close() }, icon('close'))),
      h('div', { className: 'sheet__body' }, ...body),
      h('footer', { className: 'sheet__foot' }, ...foot)));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
