import { Page } from "./Page";

/** Describe lo que el sistema hace de verdad. Si cambia el sistema, cambia aquí. */
const sections: { title: string; text: string[] }[] = [
  {
    title: "Qué guardamos",
    text: [
      "Tu correo, nombre y celular, tus pedidos, tus reservas, tus estrellas y tus calificaciones. Si empiezas una ruta con tu cuenta, también en qué parada vas, para que la continúes en otro equipo. Nada más.",
      "Tu ubicación no se guarda ni se nos envía: el camino hasta cada parada se calcula en tu propio teléfono.",
      "No guardamos números de tarjeta. Entras con Google o con tu correo y una contraseña, que guardamos cifrada: nadie puede leerla. De Google recibimos solo tu nombre, tu correo y tu foto, y la foto no la guardamos.",
    ],
  },
  {
    title: "Quién los ve",
    text: [
      "Cada negocio ve solo a los clientes que le pidieron, le reservaron o tienen su tarjeta de estrellas. Usa tu nombre y celular para atenderte.",
      "De tus calificaciones solo se muestra el promedio de todos: nadie ve cuál fue la tuya.",
      "No vendemos tus datos ni los usamos para publicidad.",
    ],
  },
  {
    title: "Qué contamos sin tu nombre",
    text: [
      "Contamos cuántas personas miran un plato o buscan algo, para que los negocios sepan qué hace falta en Loja. Ese conteo no dice quién fue.",
    ],
  },
  {
    title: "Tus derechos",
    text: [
      "Puedes corregir tus datos o borrar tu cuenta cuando quieras, en la pestaña Yo. Al borrarla, quitamos tu nombre, correo y celular de los pedidos y reservas anteriores, y tus calificaciones.",
    ],
  },
];

export function Privacy() {
  return (
    <Page title="Cómo cuidamos tus datos">
      {sections.map((s) => (
        <section key={s.title} className="mt-3 max-w-prose">
          <h2 className="mb-1 text-xl font-bold">{s.title}</h2>
          {s.text.map((p) => (
            <p key={p} className="mb-2">
              {p}
            </p>
          ))}
        </section>
      ))}
    </Page>
  );
}
