import React, { useState } from 'react';
import { useSession } from './useSession.js';
import Editor from './Editor.jsx';

const LANGUAGES = [
  'plaintext', 'javascript', 'typescript', 'python', 'java', 'c', 'c++',
  'go', 'rust', 'json', 'html', 'css', 'sql',
];
const COLORS = ['#f97316', '#22c55e', '#0ea5e9', '#eab308', '#a855f7', '#ef4444', '#14b8a6', '#6366f1', '#84cc16', '#d946ef'];

export default function App() {
  const slug = cleanSlug(window.location.pathname.split('/').filter(Boolean)[0] || 'welcome');
  const storageKey = 'spaceship:presence';
  const s = useSession(slug, storageKey);

  const [mode, setMode] = useState('peers');
  const [intro, setIntro] = useState(!window.localStorage.getItem(storageKey + ':name'));
  const [railOpen, setRailOpen] = useState(false);

  const resetDoc = () => {
    if (confirm('Clear the shared document? Everyone loses this content.')) {
      s.applyLocalEdit(0, (s.session && s.session.code.length) || 0, '');
    }
  };

  return (
    <div className="app">
      <Top s={s} slug={slug} onReset={resetDoc} railOpen={railOpen} onToggleRail={() => setRailOpen((o) => !o)} />

      <div className="layout">
        <main className="editor-pane">
          {s.status === 'online' && s.session ? (
            <>
              <div className="editor-heading">
                <div>
                  <span className="eyebrow">Live code room</span>
                  <h1>{s.session.title || 'Untitled session'}</h1>
                </div>
                <span className="doc-meta">{s.session.code.length} chars</span>
              </div>
              <Editor
                code={s.session.code}
                language={s.session.language}
                peers={s.peers}
                remoteCarets={s.remoteCarets}
                onEdit={(st, del, ins) => s.applyLocalEdit(st, del, ins)}
                onCaret={(i) => s.broadcastCaret(i)}
              />
            </>
          ) : (
            <div className="connecting"><Spinner /> Connecting to session...</div>
          )}
        </main>

        <aside className={`rail${railOpen ? ' open' : ''}`}>
          <div className="tabs">
            <button className={mode === 'peers' ? 'tab on' : 'tab'} onClick={() => { setMode('peers'); setRailOpen(false); }}>Peers <span>{s.peers.length}</span></button>
            <button className={mode === 'chat' ? 'tab on' : 'tab'} onClick={() => { setMode('chat'); setRailOpen(false); }}>Chat</button>
            <button className={mode === 'me' ? 'tab on' : 'tab'} onClick={() => { setMode('me'); setRailOpen(false); }}>You</button>
          </div>
          {mode === 'peers' ? <Peers s={s} /> : mode === 'chat' ? <Chat s={s} /> : <Me s={s} />}
          {intro && <Intro s={s} storageKey={storageKey} onDone={() => setIntro(false)} />}
        </aside>
        {railOpen && <button className="rail-backdrop" aria-label="Close sidebar" onClick={() => setRailOpen(false)} />}
      </div>

      <StatusLine s={s} slug={slug} />
    </div>
  );
}

function Top({ s, slug, onReset, railOpen, onToggleRail }) {
  const origin = `${window.location.protocol}//${window.location.host}`;
  const link = `${origin}/${slug}`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt('Copy this session link:', link);
    }
  };
  return (
    <header className="bar">
      <button className="menu-btn" aria-label="Toggle sidebar" aria-expanded={railOpen} onClick={onToggleRail}>{railOpen ? '✕' : '☰'}</button>
      <div className="brand"><span className="logo">S</span>Spaceship</div>
      <input
        className="title-input"
        value={s.session?.title || ''}
        placeholder="session title"
        maxLength={48}
        onChange={(e) => s.setTitle(e.target.value)}
      />
      <span className="slug">/{slug}</span>
      <select className="lang" value={s.session?.language || 'javascript'} onChange={(e) => s.setLanguage(e.target.value)}>
        {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
      </select>
      <div className="spacer" />
      <span className={s.status === 'online' ? 'live on' : 'live off'}><span className="livedot" />{statusLabel(s.status)}</span>
      <button className="ghost" title="Download as plain text" onClick={() => window.open(`/raw/${slug}`, '_blank')}>Raw</button>
      <button className="ghost" onClick={onReset} title="Clear shared document">Reset</button>
      <button className="primary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
    </header>
  );
}

function statusLabel(st) {
  if (st === 'online') return 'live';
  if (st === 'connecting') return 'connecting...';
  return 'offline - reconnecting';
}

function Peers({ s }) {
  return (
    <div className="peers">
      {s.peers.length === 0 && <div className="empty">No peers yet.</div>}
      {s.peers.map((p) => (
        <div className="peer" key={p.id}>
          <span className="avat" style={{ background: p.color }}>{initial(p.name)}</span>
          <span className="pname">{p.name || 'Guest'}{p.id === s.me?.id ? ' - you' : ''}</span>
        </div>
      ))}
    </div>
  );
}

function initial(nm) {
  return (nm || '?').trim().charAt(0).toUpperCase() || '?';
}

function Chat({ s }) {
  const [text, setText] = useState('');
  const send = (e) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    s.sendChat(clean);
    setText('');
  };
  return (
    <div className="chat">
      <div className="messages">
        {s.system.map((m, i) => (
          <div className="sys" key={'s' + i}>{m.text}</div>
        ))}
        {s.system.length === 0 && s.chat.length === 0 && <div className="empty">No messages yet.</div>}
        {s.chat.map((m, i) => (
          <div className="msg" key={i}>
            <span className="who" style={{ color: m.from?.color }}>{m.from?.name || '?'}</span>
            <span className="body">{m.text}</span>
          </div>
        ))}
      </div>
      <form className="chat-input" onSubmit={send}>
        <input autoComplete="off" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the room..." />
        <button className="primary" type="submit" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}

function Me({ s }) {
  return (
    <div className="me">
      <label>Display name</label>
      <input value={s.name} maxLength={24} onChange={(e) => s.setName(e.target.value)} placeholder="Guest" />
      <label>Cursor color</label>
      <div className="swatches">
        {COLORS.map((c) => (
          <button key={c} className="swatch" title={c} style={{ background: c }} onClick={() => s.setColor(c)}>
            {s.me?.color === c ? '*' : ''}
          </button>
        ))}
      </div>
    </div>
  );
}

function Intro({ s, storageKey, onDone }) {
  const [name, setName] = useState('');
  const [c, setC] = useState(COLORS[Math.floor(Math.random() * COLORS.length)]);
  const submit = (e) => {
    e.preventDefault();
    const clean = name.trim();
    window.localStorage.setItem(storageKey + ':name', clean);
    s.setName(clean);
    s.setColor(c);
    onDone();
  };
  return (
    <div className="overlay">
      <div className="intro-card">
        <div className="intro-logo">S</div>
        <h2>Join Spaceship</h2>
        <p>You're one tap from a shared, live-editing session.</p>
        <form onSubmit={submit}>
          <input
            autoFocus value={name} placeholder="Your display name (optional)"
            onChange={(e) => setName(e.target.value)} maxLength={24}
          />
          <div className="swatches big">
            {COLORS.map((cl) => (
              <button type="button" key={cl} className="swatch" style={{ background: cl }} onClick={() => setC(cl)}>
                {c === cl ? '*' : ''}
              </button>
            ))}
          </div>
          <button className="primary full" type="submit">Enter session</button>
        </form>
      </div>
    </div>
  );
}

function StatusLine({ s, slug }) {
  return (
    <footer className="statusbar">
      <span>{s.peers.length} connected - durable in-memory session - no database</span>
      <span className="hint">share <b>/{slug}</b> with anyone</span>
    </footer>
  );
}

function Spinner() {
  return <span className="spinner" />;
}

function cleanSlug(value) {
  const clean = String(value || '').replace(/[^a-zA-Z0-9-_]/g, '').slice(0, 64);
  return clean || 'welcome';
}

