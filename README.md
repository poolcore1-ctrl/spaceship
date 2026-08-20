# 🚀 Spaceship — realtime collaborative code sharing on Cloudflare Workers

A **code-share.io / paste-anything / Etherpad alternative** that runs entirely on
Cloudflare's edge with **zero managed database**. Sessions are durable Durable
Objects; any number of peers can join one session at the same time and edit it
live.

Create or join a session just by visiting a URL: `https://<your-worker>/{anything-you-like}`.
Share that link — every peer sees edits, carets and chat in real time.

---

## ✨ How it works

Cloudflare **Workers + Durable Objects** are the trick that makes "no database"
possible while keeping sessions alive and allowing simultaneous peers:

1. A **Worker** routes `/{slug}` to the static React app, and `/ws/{slug}` to a
   per-slug Durable Object.
2. A **Durable Object** is a stateful object that Cloudflare keeps warm while
   active. Each session (`slug`) maps to exactly one DO instance via
   `idFromName(slug)`. It holds the code, title, language and peer roster **in
   memory** — no SQL, no KV, no connection pool.
3. Every peer opens a WebSocket into the **same** Durable Object. Because a DO
   is single-threaded, edits from all peers are serialized in arrival order and
   broadcast to the others — trivially consistent, no coordination code.
4. Sessions auto-scale: different slugs = different Durable Objects, so the
   platform fans out horizontally with zero self-hosting.

### What this buys you
- Sessions persist for a long time **as long as peers are connected** (and DO
  storage). No database to provision, migrate or pay for at this tier.
- "Any number of peers" is bounded by a single Durable Object's live connection
  limit (default 1000 concurrent WebSockets); different sessions already use
  different objects. You can raise the single-room limit in your dashboard.

---

## 🧩 Project layout

```
├── wrangler.json            # cloudflare workers config (binds the ROOMS DO)
├── package.json             # build + deploy scripts
├── scripts/build.mjs        # compiles React → inlines into a Worker asset bundle
├── server/
│   ├── index.ts             # router: /ws, /raw, /stats + static/SPA service
│   ├── Session.ts           # Durable Object: in-memory session + broadcast
│   ├── utils.ts             # diff/apply/slug/mime helpers
│   ├── assets.ts            # served asset map (rev generate by build)
│   └── fallback.ts          # self-contained page when React isn't built yet
└── client/                  # React (Vite) frontend
    └── src/  main.jsx App.jsx useSession.js Editor.jsx highlight.js styles.css
```

---

## 🚀 Run it yourself

### Prereqs: `node >= 18`, then

```
npm install                      # root: wrangler + workers TS types
cd client && npm install && cd .. # install vite + react
```

### Local dev (two entry points)

**Run now, no build needed** — the built-in fallback page is served until you
produce the React build. `wrangler dev` starts `localhost:8787`:

```bash
npx wrangler dev
# open http://localhost:8787/welcome   (that's a real shared session!)
# open another tab http://localhost:8787/welcome and type — it syncs live
```

**Run the full React app:**

```bash
npm run build      # vite-builds client/ and regenerates server/assets.ts
npm run dev        # same as "npm run build && wrangler dev"
```

### Deploy to Cloudflare

```bash
npx wrangler login
npm run deploy     # builds React, then pushes a single Worker bundle
```

`wrangler.json` names the deploy `codespace` (rename it + set your custom
route/domain). The WebSocket + DO binding are configured there.

---

## 📡 Realtime protocol (JSON over WebSocket)

`Client → Server`: `hello`, `edit {start,del,ins,changeId}`, `caret {index}`,
`name`, `color`, `title`, `language`, `chat {text}`, `ping`.
`Server → Client`: `init`, `edit`, `caret`, `peers`, `ack`, `chat`, `system`,
`title`, `language`, `pong`.

Wiring it into your own client is trivial; the fallback page and `useSession.js`
both speak it.

---

## 🗺 Feature roadmap (not yet wired)

Prompted, permission / host (kick, lock, password), could-run button (wire to a
Judge0-compatible executor), audio call (WebRTC relay through the DO), presence
minimap, per-peer selection overlays, session export/undo-branching. The
Durable-Object design already supports all of these with no schema work.

Open an issue / PR — or just tell me what to build next. 🚀