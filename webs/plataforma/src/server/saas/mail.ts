/** Sends access links by email when a mail server is set (SMTP_URL, MAIL_FROM). Without one, the console shows the link to share by hand. */
import { createTransport, type Transporter } from 'nodemailer';

let transport: Transporter | undefined;
export const canMail = () => !!(process.env.SMTP_URL && process.env.MAIL_FROM);

/** false when it could not be sent; the reason goes to the server log, never the link. */
export async function mailLink(to: { email: string; name: string }, url: string, kind: 'invitacion' | 'clave'): Promise<boolean> {
  if (!canMail()) return false;
  const [subject, line, lasts] = kind === 'invitacion'
    ? ['Tu panel está listo', 'Ya puedes manejar tu página web. Entra a este enlace para elegir tu contraseña:', 'El enlace dura 7 días y sirve una sola vez.']
    : ['Elige una contraseña nueva', 'Entra a este enlace para elegir una contraseña nueva:', 'El enlace dura una hora y sirve una sola vez. Si no lo pediste, no hagas nada.'];
  try {
    transport ??= createTransport(process.env.SMTP_URL);
    await transport.sendMail({ from: process.env.MAIL_FROM, to: to.email, subject, text: `Hola, ${to.name}:\n\n${line}\n${url}\n\n${lasts}\n` });
    return true;
  } catch (e) {
    console.error('Mail not sent:', e instanceof Error ? e.message : 'unknown error');
    return false;
  }
}
