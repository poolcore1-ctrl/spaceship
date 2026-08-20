import { Session } from './Session';
import { sanitizeSlug, mimeFor } from './utils';
import { getAsset } from './assets';

export { Session };

export interface Env {
  ROOMS: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Realtime WebSocket: route to the per-slug Durable Object.
    // GET /ws/{slug} -> same DO instance for every peer.
    if (path.startsWith('/ws/')) {
      const slug = sanitizeSlug(decodeURIComponent(path.slice('/ws/'.length)));
      const roomId = env.ROOMS.idFromName(slug);
      const stub = env.ROOMS.get(roomId);
      return stub.fetch(request);
    }

    // Raw text, stats, and info are also served by the Durable Object.
    if (path.startsWith('/raw/') || path.startsWith('/stats/') || path === '/api/session-info') {
      const piece = path.split('/').filter(Boolean)[1] || 'welcome';
      const slug = sanitizeSlug(decodeURIComponent(piece));
      const roomId = env.ROOMS.idFromName(slug);
      const stub = env.ROOMS.get(roomId);
      return stub.fetch(request);
    }

    return serveStatic(url);
  },
};

function serveStatic(url: URL): Response {
  let path = url.pathname;

  if (path === '/' || path === '' || !assetExists(path)) {
    path = '/index.html';
  }

  const asset = getAsset(path === '/index.html' ? 'index.html' : path.replace(/^\//, ''));
  if (asset !== undefined) {
    return new Response(asset, {
      headers: {
        'content-type': mimeFor(path),
        'cache-control': path === '/index.html' ? 'no-store' : 'public, max-age=3600',
      },
    });
  }

  const fallback = getAsset('index.html');
  if (fallback !== undefined) {
    return new Response(fallback, { headers: { 'content-type': mimeFor('index.html') } });
  }
  return new Response('Build the frontend with `npm run build`.', { status: 202 });
}

function assetExists(path: string): boolean {
  return typeof getAsset(path.replace(/^\//, '')) === 'string';
}
