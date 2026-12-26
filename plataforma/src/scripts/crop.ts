/**
 * Framing a photo: drag to move, pinch, wheel, slider or keys to zoom. Beside it, the real page with the
 * photo already in place, so what the owner sees is what visitors will get.
 */
import type { Crop } from '../server/saas/content';
import { h, sheet } from './dom';

export interface Target { page: string; find: (doc: Document) => HTMLImageElement | null | undefined; title?: string }
interface Options {
  url: string; // the original
  width: number;
  height: number;
  aspect?: number; // absent => the photo's own shape
  crop?: Crop;
  minWidth: number; // narrowest cut, in pixels of the original, that still looks sharp
  target?: Target;
}

const PHONE = 390;

/** The chosen framing, or undefined when the owner closes without choosing. */
export function framePhoto(o: Options): Promise<Crop | undefined> {
  return new Promise((done) => {
    const aspect = o.aspect ?? o.width / o.height;
    // The widest cut that fits in the photo is zoom 1; zooming in makes the cut narrower.
    const widest = Math.min(o.width, o.height * aspect);
    const maxZoom = Math.max(1, Math.min(5, widest / o.minWidth));
    let zoom = o.crop ? Math.min(maxZoom, Math.max(1, widest / (o.crop.w * o.width))) : 1;
    let cx = o.crop ? (o.crop.x + o.crop.w / 2) * o.width : o.width / 2;
    let cy = o.crop ? (o.crop.y + o.crop.h / 2) * o.height : o.height / 2;
    let chosen: Crop | undefined;

    const cut = () => ({ w: widest / zoom, h: widest / zoom / aspect });
    const img = h('img', { src: o.url, alt: '', draggable: false });
    const box = h('div', { className: 'crop', tabIndex: 0, role: 'group', 'aria-label': 'Encuadre de la foto. Muévela con las flechas y acércala con más y menos.' }, img);
    box.style.aspectRatio = String(aspect);
    box.style.maxWidth = `calc(52svh * ${aspect})`;
    const slider = h('input', { type: 'range', min: '1', max: String(maxZoom), step: '0.01', value: String(zoom), 'aria-label': 'Acercar la foto', disabled: maxZoom <= 1.01 });

    const draw = () => {
      zoom = Math.min(maxZoom, Math.max(1, zoom));
      const { w, h: high } = cut();
      cx = Math.min(o.width - w / 2, Math.max(w / 2, cx));
      cy = Math.min(o.height - high / 2, Math.max(high / 2, cy));
      const scale = box.clientWidth / w;
      img.style.width = `${o.width * scale}px`;
      img.style.transform = `translate(${-(cx - w / 2) * scale}px, ${-(cy - high / 2) * scale}px)`;
      slider.value = String(zoom);
      clearTimeout(timer);
      timer = setTimeout(show, 160);
    };
    const value = (): Crop => {
      const { w, h: high } = cut();
      const part = (n: number, of: number) => Math.min(1, Math.max(0, Math.round((n / of) * 10_000) / 10_000));
      return { x: part(cx - w / 2, o.width), y: part(cy - high / 2, o.height), w: part(w, o.width), h: part(high, o.height) };
    };

    // Preview: the current cut goes into the photo of the real page.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let place: HTMLImageElement | null | undefined;
    let shown = '';
    const frame = o.target && h('iframe', { src: o.target.page, title: 'Vista previa de tu web', tabIndex: -1, 'aria-hidden': 'true' });
    const screen = h('div', { className: 'preview__box' }, frame);
    const show = () => {
      if (!place || !img.complete) return;
      const { w, h: high } = cut();
      const canvas = h('canvas', { width: Math.min(900, Math.round(w)) });
      canvas.height = Math.round(canvas.width / aspect);
      canvas.getContext('2d')!.drawImage(img, cx - w / 2, cy - high / 2, w, high, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob || !place) return;
        URL.revokeObjectURL(shown);
        place.src = shown = URL.createObjectURL(blob);
      }, 'image/jpeg', 0.85);
    };
    frame?.addEventListener('load', () => {
      const doc = frame.contentDocument;
      place = doc && o.target!.find(doc);
      if (!doc || !place) return void preview.remove();
      place.style.objectPosition = '50% 50%';
      doc.documentElement.classList.remove('lux'); // no entrance animations: the photo is simply there
      const title = doc.querySelector('.item h1');
      if (o.target!.title && title) title.textContent = o.target!.title;
      // Scrolled by hand: scrollIntoView would move this sheet as well. The page's own bar takes 72 px.
      const view = doc.defaultView!;
      doc.documentElement.style.overflow = 'hidden';
      const at = place.getBoundingClientRect();
      view.scrollTo({ top: view.scrollY + at.top - Math.max(84, (view.innerHeight - at.height) / 3), behavior: 'instant' });
      show();
    });
    const preview = h('div', { className: 'preview' }, h('p', { className: 'label' }, 'Así se verá en un celular'), screen);

    const drag = new Map<number, { x: number; y: number }>();
    const spread = () => { const [a, b] = [...drag.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); drag.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    box.addEventListener('pointermove', (e) => {
      const from = drag.get(e.pointerId);
      if (!from) return;
      const before = drag.size === 2 ? spread() : 0;
      const scale = box.clientWidth / cut().w;
      cx -= (e.clientX - from.x) / scale / drag.size;
      cy -= (e.clientY - from.y) / scale / drag.size;
      drag.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (before) zoom *= spread() / before;
      draw();
    });
    for (const end of ['pointerup', 'pointercancel']) box.addEventListener(end, (e) => drag.delete((e as PointerEvent).pointerId));
    box.addEventListener('wheel', (e) => { e.preventDefault(); zoom *= Math.exp(-e.deltaY / 600); draw(); }, { passive: false });
    box.addEventListener('keydown', (e) => {
      const step = cut().w / 20;
      const act: Record<string, () => void> = { ArrowLeft: () => (cx -= step), ArrowRight: () => (cx += step), ArrowUp: () => (cy -= step), ArrowDown: () => (cy += step), '+': () => (zoom *= 1.1), '-': () => (zoom /= 1.1) };
      if (!act[e.key]) return;
      e.preventDefault();
      act[e.key]();
      draw();
    });
    slider.addEventListener('input', () => { zoom = Number(slider.value); draw(); });

    const dialog = sheet('Encuadra la foto', [
      h('div', { className: 'stack' }, box, h('label', { className: 'zoom' }, h('span', {}, 'Lejos'), slider, h('span', {}, 'Cerca')), h('p', { className: 'soft small' }, 'Mueve la foto con el dedo y acércala hasta que te guste.')),
      frame && preview,
    ], [
      h('button', { type: 'button', className: 'btn btn--line', onclick: () => dialog.close() }, 'Cancelar'),
      h('button', { type: 'button', className: 'btn', onclick: () => { chosen = value(); dialog.close(); } }, 'Usar esta foto'),
    ], !!frame);
    const resize = new ResizeObserver(() => {
      draw();
      if (!frame) return;
      const k = screen.clientWidth / PHONE;
      Object.assign(frame.style, { width: `${PHONE}px`, height: `${screen.clientHeight / k}px`, transform: `scale(${k})` });
    });
    resize.observe(box);
    if (frame) resize.observe(screen);
    img.addEventListener('load', draw);
    dialog.addEventListener('close', () => { resize.disconnect(); clearTimeout(timer); URL.revokeObjectURL(shown); done(chosen); });
  });
}
