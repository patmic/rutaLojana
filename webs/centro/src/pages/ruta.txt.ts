/** The walking log as Markdown. VISITAS.md is a copy of it: curl http://localhost:4330/ruta.txt > VISITAS.md */
import { PARADAS, SALIDAS } from '../data/paradas';
import { ficha } from '../kit/enlaces';

export const GET = () => {
  const partes = SALIDAS.map((s, i) => {
    const filas = PARADAS.filter((p) => p.salida === i).map((p) =>
      [
        `### ${p.num}. ${p.nombre}${p.lujo ? ' (de lujo)' : ''}`,
        '',
        ...p.sedes.map(
          (x) =>
            `${x.nombre ? `${x.nombre}: ` : ''}${x.direccion}. ${x.telVista ? `Teléfono ${x.telVista}` : 'Sin teléfono publicado'}. ${x.horario.map(([d, h]) => `${d} ${h}`).join('; ') || 'Horario no publicado'}. [Ficha de Google](${ficha(x)})`,
        ),
        '',
        `- ${p.rubro}. Web: ${p.lujo ? p.web : `\`${p.web}\``}`,
        `- Muestra: ${p.visita.muestra}`,
        `- Confirma: ${p.visita.confirma}`,
        `- Ofrece después: ${p.visita.ofrece}`,
        '',
      ].join('\n'),
    );
    return `## Salida ${i + 1}: ${s.nombre}\n\n${filas.length} paradas, ${(s.metros / 1000).toFixed(1).replace('.', ',')} km a pie.\n\n${filas.join('\n')}`;
  });
  return new Response(
    `# Ruta de visitas en Loja\n\n${PARADAS.length} negocios en orden de caminata: las primeras tres salidas cubren las 16 webs de lujo. Datos de Google Maps del 24 de diciembre de 2026; los celulares se asumen con WhatsApp hasta confirmarlos.\n\n${partes.join('\n')}`,
    { headers: { 'content-type': 'text/plain; charset=utf-8' } },
  );
};
