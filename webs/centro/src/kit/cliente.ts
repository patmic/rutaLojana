/** Small browser helpers shared by the page scripts. */

/** Points a link carrying data-wa="593..." to a WhatsApp chat with the given text. */
export function pon(a: HTMLAnchorElement, texto: string) {
  a.href = `https://wa.me/${a.dataset.wa}?text=${encodeURIComponent(texto)}`;
}

/** Single choice in a group of buttons: keeps aria-pressed and reports the chosen one. */
export function elige(caja: Element, avisa: (b: HTMLButtonElement) => void) {
  const todos = [...caja.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
  todos.forEach((b) =>
    b.addEventListener('click', () => {
      todos.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      avisa(b);
    }),
  );
}

/** The pressed button of a group. */
export const elegido = (caja: Element) => caja.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!;
export const uno = <T extends Element>(q: string, en: ParentNode = document) => en.querySelector<T>(q)!;
export const todos = <T extends Element>(q: string, en: ParentNode = document) => [...en.querySelectorAll<T>(q)];
/** The pressed button of the group marked data-g="name". */
export const eleccion = (nombre: string) => elegido(uno(`[data-g="${nombre}"]`));
/** The text of an element as it goes inside a sentence. */
export const dicho = (e: Element) => e.textContent!.trim().toLowerCase();
/** A day as a date field writes it, yyyy-mm-dd, in the visitor's own time. */
export const iso = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
