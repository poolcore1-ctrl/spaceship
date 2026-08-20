import { useEffect, useRef, useState } from 'react';

export function useSession(slug, localStorageName) {
  const [status, setStatus] = useState('connecting');
  const [me, setMe] = useState(null);
  const [peers, setPeers] = useState([]);
  const [session, setSession] = useState(null);
  const [chat, setChat] = useState([]);
  const [system, setSystem] = useState([]);
  const [remoteCarets, setRemoteCarets] = useState({});

  const wsRef = useRef(null);
  const sessionRef = useRef(session);
  const meRef = useRef(me);
  const sendRef = useRef(() => {});
  sessionRef.current = session;
  meRef.current = me;

  const [name, setName] = useState(
    () => window.localStorage.getItem(localStorageName + ':name') || '',
  );

  const setPersistName = (n) => {
    const clean = (n || '').trim().slice(0, 24);
    setName(clean);
    window.localStorage.setItem(localStorageName + ':name', clean);
    setMe((prev) => (prev ? { ...prev, name: clean || prev.name } : prev));
    if (clean) sendRef.current({ type: 'name', name: clean });
  };

  useEffect(() => {
    let dropped = false;
    let ws;
    let pingTimer;
    let reconnectTimer;
    let reconnect = 0;

    const wsUrl = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/ws/${slug}`;
    };

    const send = (obj) => {
      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(obj));
    };
    sendRef.current = send;

    const handle = (m) => {
      switch (m.type) {
        case 'init': {
          const stored = window.localStorage.getItem(localStorageName + ':name') || '';
          const profile = {
            id: m.id,
            name: stored || m.name || 'Guest',
            color: m.color || '#8b5cf6',
          };
          setSession({ code: m.code || '', title: m.title || '', language: m.language || 'javascript' });
          setMe(profile);
          setPeers(normalizePeers(m.peers));
          setChat(Array.isArray(m.chat) ? m.chat.slice(-200) : []);
          if (stored && stored !== m.name) sendRef.current({ type: 'name', name: stored });
          break;
        }
        case 'ack':
          setMe((prev) => (prev ? { ...prev, ...m.me } : prev));
          break;
        case 'peers': {
          const nextPeers = normalizePeers(m.peers);
          const ids = new Set(nextPeers.map((p) => p.id));
          setPeers(nextPeers);
          setRemoteCarets((carets) => Object.fromEntries(Object.entries(carets).filter(([id]) => ids.has(id))));
          break;
        }
        case 'edit': {
          if (m.id && m.id === meRef.current?.id) break;
          const cur = sessionRef.current?.code || '';
          const code = applyReplace(cur, m.start, m.del, m.ins || '');
          setSession((s) => (s ? { ...s, code } : s));
          break;
        }
        case 'caret':
          if (m.id && m.id !== meRef.current?.id) {
            setRemoteCarets((c) => ({ ...c, [m.id]: clampIndex(m.index, sessionRef.current?.code || '') }));
          }
          break;
        case 'title':
          setSession((s) => (s ? { ...s, title: m.title || '' } : s));
          break;
        case 'language':
          setSession((s) => (s ? { ...s, language: m.language || 'javascript' } : s));
          break;
        case 'chat':
          setChat((c) => [...c.slice(-199), m.message]);
          break;
        case 'system':
          setSystem((s) => [...s.slice(-49), m]);
          break;
        default:
      }
    };

    const open = () => {
      if (dropped) return;
      setStatus('connecting');
      ws = new WebSocket(wsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus('online');
        reconnect = 0;
        sendRef.current({ type: 'ping' });
      };

      ws.onmessage = (e) => {
        try { handle(JSON.parse(e.data)); } catch { /* ignore malformed frames */ }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        setStatus('offline');
        if (!dropped) {
          reconnect += 1;
          const delay = Math.min(750 * 2 ** reconnect, 5000);
          reconnectTimer = window.setTimeout(open, delay);
        }
      };

      ws.onerror = () => ws.close();
    };

    open();
    pingTimer = window.setInterval(() => sendRef.current({ type: 'ping' }), 15000);

    return () => {
      dropped = true;
      window.clearInterval(pingTimer);
      window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [slug, localStorageName]);

  const broadcastCaret = (index) => {
    sendRef.current({ type: 'caret', index: clampIndex(index, sessionRef.current?.code || '') });
  };

  const applyLocalEdit = (start, del, ins) => {
    const cur = sessionRef.current?.code || '';
    const code = applyReplace(cur, start, del, ins);
    if (code === cur) return;
    setSession((s) => (s ? { ...s, code } : s));
    sendRef.current({ type: 'edit', start, del, ins, changeId: uid() });
  };

  const setTitle = (title) => {
    const clean = String(title || '').slice(0, 48);
    setSession((s) => (s ? { ...s, title: clean } : s));
    sendRef.current({ type: 'title', title: clean });
  };

  const setLanguage = (language) => {
    const clean = String(language || 'javascript').slice(0, 32);
    setSession((s) => (s ? { ...s, language: clean } : s));
    sendRef.current({ type: 'language', language: clean });
  };

  return {
    status,
    me,
    peers,
    session,
    chat,
    system,
    remoteCarets,
    name,
    setName: setPersistName,
    broadcastCaret,
    applyLocalEdit,
    setTitle,
    setLanguage,
    setColor: (color) => sendRef.current({ type: 'color', color }),
    sendChat: (text) => sendRef.current({ type: 'chat', text }),
  };
}

export function applyReplace(src, start, del, ins) {
  const len = src.length;
  const s = Math.max(0, Math.min(Number(start) || 0, len));
  const d = Math.max(0, Math.min(Number(del) || 0, len - s));
  return src.slice(0, s) + (ins || '') + src.slice(s + d);
}

export function diffText(before, after) {
  const a = before || '';
  const b = after || '';
  const L = Math.max(a.length, b.length);
  let s = 0;
  while (s < L && a[s] === b[s]) s++;
  let e1 = a.length;
  let e2 = b.length;
  while (e1 > s && e2 > s && a[e1 - 1] === b[e2 - 1]) { e1--; e2--; }
  return { start: s, del: e1 - s, ins: b.substring(s, e2) };
}

function normalizePeers(peers) {
  return (peers || []).map((p) => ({
    id: p.id,
    name: p.name || 'Guest',
    color: p.color || '#8b5cf6',
  })).filter((p) => p.id);
}

function clampIndex(index, code) {
  return Math.max(0, Math.min(Number(index) || 0, code.length));
}

let counter = 0;
function uid() {
  counter = (counter + 1) % 1e6;
  return Date.now().toString(36) + '-' + counter;
}
