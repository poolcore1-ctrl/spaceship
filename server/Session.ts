import { DurableObject } from 'cloudflare:workers';
import { applyEdit, makeId } from './utils';

export interface PeerInfo {
  id: string;
  name: string;
  color: string;
  caret: number;
  lastSeen: number;
}

const PALETTE = [
  '#f97316', '#22c55e', '#0ea5e9', '#eab308',
  '#a855f7', '#ef4444', '#14b8a6', '#f43f5e',
  '#6366f1', '#84cc16', '#06b6d4', '#d946ef',
];

const LANGUAGES = new Set([
  'plaintext', 'javascript', 'typescript', 'python', 'java', 'c', 'c++',
  'go', 'rust', 'json', 'html', 'css', 'sql',
]);

export interface ChatMessage {
  from: { id: string; name: string; color: string };
  text: string;
  at: number;
}

export const MAX_CHAT = 1000;
export class Session extends DurableObject {
  code = '// Welcome to Spaceship\n// Everything you type syncs live to every peer.\n';
  title = 'A new idea';
  language = 'javascript';
  touched = Date.now();

  // Chat lives in DO state too - same lifetime as the code, not bound to peers.
  chat: ChatMessage[] = [];

  private rooms: Map<WebSocket, PeerInfo> = new Map();

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: this.cors(request) });
    }

    const upgrade = request.headers.get('Upgrade') || '';
    if (upgrade.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, serverWs] = Object.values(pair) as [WebSocket, WebSocket];
      this.handleSession(serverWs);
      return new Response(null, { status: 101, webSocket: client });
    }

    const url = new URL(request.url);
    if (url.pathname.startsWith('/raw/')) {
      return new Response(this.code, {
        headers: { 'content-type': 'text/plain; charset=utf-8', ...this.cors(request) },
      });
    }
    if (url.pathname.startsWith('/stats/')) {
      return Response.json(
        { peers: this.rooms.size, language: this.language, title: this.title, chars: this.code.length },
        { headers: this.cors(request) },
      );
    }
    return new Response('Not found', { status: 404, headers: this.cors(request) });
  }

  private cors(request: Request): Record<string, string> {
    return {
      'access-control-allow-origin': request.headers.get('origin') || '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'content-type',
      'cache-control': 'no-store',
    };
  }

  private async handleSession(ws: WebSocket): Promise<void> {
    this.touched = Date.now();
    const info: PeerInfo = {
      id: makeId('p'),
      name: `Guest ${this.rooms.size + 1}`,
      color: PALETTE[this.rooms.size % PALETTE.length],
      caret: 0,
      lastSeen: Date.now(),
    };
    this.rooms.set(ws, info);
    ws.accept();

    this.send(ws, {
      type: 'init',
      ...this.snapshot(),
      id: info.id,
      name: info.name,
      color: info.color,
      peers: this.peerList(),
      chat: this.chat,
    });
    this.broadcast({ type: 'system', text: `${info.name} joined`, tone: 'join' }, info.id);
    this.broadcastPeers();

    ws.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : '';
      if (!raw || raw.length > 8000) return;
      this.touched = Date.now();
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
      this.route(ws, info, msg);
    });

    ws.addEventListener('close', () => this.drop(ws, `${info.name} left`));
    ws.addEventListener('error', () => this.drop(ws, `${info.name} lost connection`));
  }

  private route(ws: WebSocket, info: PeerInfo, msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'edit': {
        const start = finiteNumber(msg.start);
        const del = finiteNumber(msg.del);
        const ins = typeof msg.ins === 'string' ? msg.ins.slice(0, 8000) : '';
        const next = applyEdit(this.code, { start, del, ins });
        if (next === this.code) break;
        this.code = next;
        this.broadcast({ type: 'edit', start, del, ins, id: info.id, changeId: String(msg.changeId || '') }, info.id);
        this.touched = Date.now();
        break;
      }
      case 'caret': {
        const index = Math.max(0, Math.min(finiteNumber(msg.index), this.code.length));
        info.caret = index;
        info.lastSeen = Date.now();
        this.broadcast({ type: 'caret', id: info.id, index }, info.id);
        break;
      }
      case 'name': {
        const name = String(msg.name || '').trim().slice(0, 24);
        if (!name) break;
        info.name = name;
        this.send(ws, { type: 'ack', me: { id: info.id, name: info.name, color: info.color } });
        this.broadcastPeers();
        break;
      }
      case 'color': {
        const color = String(msg.color || '').match(/^#[0-9a-f]{6}$/i)?.[0];
        if (!color) break;
        info.color = color;
        this.send(ws, { type: 'ack', me: { id: info.id, name: info.name, color: info.color } });
        this.broadcastPeers();
        break;
      }
      case 'title': {
        this.title = String(msg.title || '').trim().slice(0, 48) || 'Untitled session';
        this.broadcast({ type: 'title', title: this.title });
        break;
      }
      case 'language': {
        const language = String(msg.language || '').toLowerCase().slice(0, 32);
        if (!LANGUAGES.has(language)) break;
        this.language = language;
        this.broadcast({ type: 'language', language: this.language });
        break;
      }
      case 'chat': {
        const text = String(msg.text || '').trim().slice(0, 500);
        if (!text) break;
        const message: ChatMessage = {
          from: { id: info.id, name: info.name, color: info.color },
          text,
          at: Date.now(),
        };
        // Store in DO state so chat lives as long as the code - it is NOT
        // removed when a peer leaves.
        this.chat.push(message);
        if (this.chat.length > MAX_CHAT) this.chat.splice(0, this.chat.length - MAX_CHAT);
        this.broadcast({ type: 'chat', message });
        break;
      }
      case 'ping':
        this.send(ws, { type: 'pong' });
        break;
    }
  }

  private drop(ws: WebSocket, text: string): void {
    if (this.rooms.delete(ws)) {
      this.broadcast({ type: 'system', text, tone: 'leave' });
      this.broadcastPeers();
    }
  }

  private snapshot() {
    return { code: this.code, title: this.title, language: this.language };
  }

  private peerList() {
    return [...this.rooms.values()].map(({ id, name, color }) => ({ id, name, color }));
  }

  private broadcastPeers(): void {
    this.broadcast({ type: 'peers', peers: this.peerList() });
  }

  private send(ws: WebSocket, obj: unknown): void {
    try { ws.send(JSON.stringify(obj)); } catch { /* socket closed */ }
  }

  private broadcast(obj: unknown, exceptId?: string | null): void {
    const text = JSON.stringify(obj);
    for (const [ws, info] of this.rooms) {
      if (exceptId && info.id === exceptId) continue;
      try { ws.send(text); } catch { this.rooms.delete(ws); }
    }
  }
}

function finiteNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}
