import type { Negocio, Sede } from './tipos';

export const wa = (n: Negocio, texto = n.mensaje, s: Sede = n.sedes[0]) => {
  const num = s.wa ?? n.sedes.find((x) => x.wa)?.wa;
  // Without a known WhatsApp the button still works: it calls the shop.
  return num ? `https://wa.me/${num.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}` : s.tel ? `tel:${s.tel}` : ficha(s);
};
export const tieneWa = (n: Negocio) => n.sedes.some((s) => s.wa);
export const tel = (s: Sede) => `tel:${s.tel}`;
export const ruta = (s: Sede) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;
export const ficha = (s: Sede) => `https://maps.google.com/maps?cid=${s.cid}`;

/** Digits of the WhatsApp number, for links a script completes in the browser. */
export const num = (s: Sede) => (s.wa ?? '').replace(/\D/g, '');
