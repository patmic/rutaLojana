/** Step-by-step help for what owners make themselves: the 3D of a dish and the 360° tour. */
import { h, icon, sheet } from './dom';

const steps = (...items: (string | (Node | string)[])[]) => h('ol', { className: 'steps' }, ...items.map((i) => h('li', {}, h('span', {}, ...(Array.isArray(i) ? i : [i])))));
const strong = (t: string) => h('strong', {}, t);
const out = (text: string, href: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

function guide(title: string, ...body: (Node | string)[]) {
  const ok = h('button', { type: 'button', className: 'btn', onclick: () => dialog.close() }, 'Entendido');
  const dialog = sheet(title, body, [ok]);
}

export const guide3d = () => guide('Cómo hacer un plato en 3D',
  h('p', {}, 'Lo haces con tu celular, sin equipo especial. La primera vez calcula media hora.'),
  steps(
    ['Instala ', out('KIRI Engine', 'https://www.kiriengine.app/'), '. Tiene plan gratis en iPhone y Android.'],
    ['Pon el plato servido en una mesa con ', strong('luz pareja'), ', cerca de una ventana y sin sol directo.'],
    ['En la app elige ', strong('Photo Scan'), ' y toma entre 60 y 100 fotos. El plato no se mueve: ', strong('caminas tú a su alrededor'), '. Da una vuelta a la altura del plato y otra desde más arriba.'],
    'Espera a que la app arme el modelo. Si salió parte de la mesa, recórtala ahí mismo.',
    ['Toca exportar, elige ', strong('GLB'), ' y guarda el archivo en tu celular. Si llega en un ZIP, súbelo tal cual.'],
    ['Vuelve aquí, abre el plato y toca ', strong('Subir modelo 3D'), '. Lo vas a ver girando antes de publicarlo.']),
  h('div', { className: 'note' }, h('p', {}, strong('Para que salga bien')), h('ul', { className: 'dots' },
    h('li', {}, 'Funciona mejor con comida que tenga textura: carnes, tamales, bolones, postres.'),
    h('li', {}, 'Las sopas, los vasos y lo muy brillante suelen salir mal.'),
    h('li', {}, 'Puede pesar hasta 25 MB. Con menos de 10 MB, tu web carga más rápido.'))));

export const guide360 = () => guide('Cómo hacer tu recorrido 360°',
  h('p', {}, 'Es una foto por cada parte del local. Con dos o tres ya tienes un buen recorrido.'),
  h('h3', {}, 'Con tu celular'),
  steps(
    'Ordena el lugar, prende las luces y espera a que no haya gente pasando.',
    ['Párate ', strong('en el centro'), ', abre la cámara y elige el modo ', strong('Panorama'), '.'],
    ['Con el celular parado, toca el botón y ', strong('gira despacio sobre ti'), ', siguiendo la línea de la pantalla. Llega lo más lejos que te deje.'],
    ['Vuelve aquí, toca ', strong('Agregar lugar'), ' y elige esa foto.'],
    'Ponle nombre («Terraza») y di qué parte del local es («Segundo piso»).'),
  h('h3', {}, 'Con una cámara 360°'),
  h('p', {}, 'Si tienes una o te la prestan (Insta360, Ricoh Theta), se ve también el techo y el piso.'),
  steps(
    'Ponla en un trípode a la altura de los ojos, sal del cuarto y dispara desde tu celular.',
    ['En la app de la cámara exporta la ', strong('foto 360° completa en JPG'), ', no un recorte.'],
    'Súbela aquí igual que las otras.'),
  h('div', { className: 'note' }, h('p', {}, strong('Sube la foto original.'), ' Si te la mandas por WhatsApp pierde calidad y se ve borrosa.')));

export const guideButton = (open: () => void, label = 'Guía: cómo hacerlo') => h('button', { type: 'button', className: 'guide', onclick: open }, icon('help'), label);
