import { fileURLToPath } from 'node:url';

const PEDIDOS = fileURLToPath(new URL('../../plataforma/data/orders.sqlite', import.meta.url));

/**
 * The /pedidos/<slug>/ door of the board while developing: it opens the staff page of the platform running on this PC (port 4321).
 * On the server the guard answers that address, so this file is never part of a build.
 */
export const pedidosLocales = {
  name: 'pedidos-locales',
  hooks: {
    'astro:server:setup': ({ server }) => {
      server.middlewares.use('/pedidos', async (req, res, next) => {
        const slug = /^\/([a-z0-9-]+)\/?$/.exec(req.url ?? '')?.[1];
        if (!slug) return next();
        let key;
        try {
          const { DatabaseSync } = await import('node:sqlite');
          const db = new DatabaseSync(PEDIDOS, { readOnly: true });
          key = db.prepare('SELECT key FROM staff_keys WHERE tenant = ?').get(slug)?.key;
          db.close();
        } catch {
          // The platform has not been opened on this PC yet: there is no order database to read.
        }
        const host = (req.headers.host ?? 'localhost').split(':')[0];
        res.writeHead(
          key ? 302 : 404,
          key
            ? { Location: `http://${host}:4321/${slug}/mesero/${key}/`, 'Cache-Control': 'no-store' }
            : { 'Content-Type': 'text/plain; charset=utf-8' },
        );
        res.end(key ? '' : 'Abre primero los pedidos de este negocio desde el panel de control (puerto 4321).');
      });
    },
  },
};
