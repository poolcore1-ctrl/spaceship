import React, { useEffect, useMemo, useRef } from 'react';
import { highlight } from './highlight.js';
import { diffText } from './useSession.js';

const LINE = 1.55;
const FS = 14;

export default function Editor({ code, language, onEdit, onCaret, remoteCarets, peers }) {
  const prevRef = useRef(code);

  useEffect(() => {
    prevRef.current = code;
  }, [code]);

  const lines = useMemo(() => code.split('\n'), [code]);
  const maxLineLen = Math.max(1, ...lines.map((l) => l.length));
  const languageId = useMemo(() => (language || 'javascript').toLowerCase(), [language]);
  const highlighted = useMemo(() => highlight(code, languageId), [code, languageId]);
  const peerById = useMemo(() => Object.fromEntries((peers || []).map((p) => [p.id, p])), [peers]);

  const markers = useMemo(() => {
    const map = {};
    for (const [pid, rawIdx] of Object.entries(remoteCarets || {})) {
      const idx = Math.max(0, Math.min(Number(rawIdx) || 0, code.length));
      let line = 0;
      for (let i = 0; i < idx; i++) if (code[i] === '\n') line++;
      (map[line] = map[line] || []).push(peerById[pid] || { name: 'peer', color: '#8b5cf6' });
    }
    return map;
  }, [code, remoteCarets, peerById]);

  const onInput = (e) => {
    const value = e.target.value;
    const delta = diffText(prevRef.current, value);
    prevRef.current = value;
    if (delta.del || delta.ins) onEdit(delta.start, delta.del, delta.ins);
    onCaret(e.target.selectionStart);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.target;
      const s = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = ta.value.slice(0, s) + '  ' + ta.value.slice(end);
      ta.value = next;
      prevRef.current = next;
      onEdit(s, end - s, '  ');
      window.requestAnimationFrame(() => {
        ta.setSelectionRange(s + 2, s + 2);
        onCaret(s + 2);
      });
    }
  };

  return (
    <div className="editor-surface">
      <div className="gutter" style={{ fontSize: FS, lineHeight: LINE }}>
        {lines.map((_, i) => (
          <div key={i} className="gutter-line" style={{ height: FS * LINE }}>
            {i + 1}
            {(markers[i] || []).map((p, j) => (
              <span key={j} className="caret-marker" title={p.name} style={{ background: p.color }} />
            ))}
          </div>
        ))}
      </div>

      <pre
        className="highlight-layer"
        aria-hidden="true"
        style={{ fontSize: FS, lineHeight: LINE }}
        dangerouslySetInnerHTML={{ __html: highlighted || ' ' }}
      />

      <textarea
        className="edit-layer"
        style={{
          fontSize: FS,
          lineHeight: LINE,
          width: Math.max(640, 8 + maxLineLen * FS * 0.6),
          height: Math.max(320, (lines.length * LINE + 2) * FS),
        }}
        wrap="off"
        spellCheck="false"
        autoCorrect="off"
        autoCapitalize="off"
        value={code}
        onChange={onInput}
        onKeyDown={onKeyDown}
        onSelect={(e) => onCaret(e.target.selectionStart)}
        onBlur={(e) => onCaret(e.target.selectionStart)}
      />
    </div>
  );
}
