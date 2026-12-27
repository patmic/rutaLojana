/** Facts of one business. Only confirmed data goes here; anything unknown is left out. */
export interface Sede {
  nombre?: string; // only when there are several branches
  direccion: string;
  referencia?: string;
  lat: number;
  lng: number;
  cid: string; // Google Maps listing id
  tel?: string; // E.164: +593998765432
  telVista?: string; // as people read it: 099 876 5432
  wa?: string; // WhatsApp number in E.164; mobile numbers from Google are assumed to have it
  horario: [dias: string, horas: string][];
  abre: string[]; // schema.org hours, "Mo-Sa 09:00-19:00"
}

export interface Negocio {
  slug: string;
  nombre: string;
  rubro: string; // plain words: "Heladería"
  schema: string; // schema.org type
  titulo: string; // <title>
  desc: string;
  color: string; // browser bar and icon
  tinta?: string; // icon letter colour
  hero: string; // photo id for the share picture
  mensaje: string; // first WhatsApp message
  redes?: { nombre: string; url: string }[];
  sedes: Sede[];
}
