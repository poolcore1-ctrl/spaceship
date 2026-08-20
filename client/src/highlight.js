/**
 * Lightweight syntax highlighter that renders the editor background.
 * Escapes input and emits <span> HTML for each token category.
 */

const CAT = {
  kw: 'tok-kw', str: 'tok-str', num: 'tok-num', cm: 'tok-cm',
  fn: 'tok-fn', sec: 'tok-sec', t: 'tok-t', tag: 'tok-t',
  attr: 'tok-attr', punct: 'tok-punct', cls: 'tok-cls', prop: 'tok-prop',
};

const KEYWORDS = {
  javascript: 'break case catch class const continue debugger default delete do else enum export extends finally for function if import in instanceof new return super switch this throw try typeof var void while with yield await async of let static get set null true false undefined',
  typescript: 'break case catch class const continue debugger default delete do else enum export extends finally for function if import in instanceof new return super switch this throw try typeof var void while with yield await async of let static get set public private protected readonly interface type namespace declare null true false undefined',
  python: 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False',
  java: 'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null',
  c: 'auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while sizeof NULL true false',
  'c++': 'auto break case char class const constexpr continue default delete do double else enum explicit export extern float for friend goto if inline int long mutable namespace new noexcept operator private protected public register reinterpret_cast return short signed sizeof static struct switch template this throw try typedef typename union unsigned using virtual void volatile while sizeof NULL true false nullptr',
  go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var',
  rust: 'as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self static struct super trait type unsafe use where while loop true false',
  json: 'true false null',
  sql: 'select from where insert into values update set delete create table primary key foreign references join left right inner outer on group by order having limit union all distinct as and or not null default index unique check constraint view procedure function if else case when then end begin commit rollback',
};

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Full highlighted HTML for a code string. Safe to inject via innerHTML.
 */
export function highlight(code, lang) {
  const l = (lang || 'javascript').toLowerCase();
  if (l === 'html' || l === 'xml' || l === 'css') return markupPath(code, l);
  if (l === 'plaintext' || l === 'text' || !KEYWORDS[l]) return basicHighlight(escapeHtml(code));

  const kw = new Set((KEYWORDS[l] || '').split(/\s+/));
  const out = [];
  let i = 0;
  const n = code.length;

  // Pre-scan stored comments so they are emitted atomically.
  const commentSpans = [];
  const re = /(?:\/\/.*$|\/\*[\s\S]*?\*\/|#.*$)/gm;
  let cm;
  while ((cm = re.exec(code))) commentSpans.push([cm.index, cm.index + cm[0].length, cm[0]]);
  let ci = 0;

  const STR = /(?:("(?:[^"\\]|\\.)*")|\'(?:[^\'\\]|\\.)*\'|`(?:[^`\\]|\\.)*`)/g;

  while (i < n) {
    while (ci < commentSpans.length && commentSpans[ci][1] <= i) ci++;
    if (ci < commentSpans.length && i >= commentSpans[ci][0]) {
      out.push(span('cm', escapeHtml(commentSpans[ci][2])));
      i = commentSpans[ci][1];
      continue;
    }
    STR.lastIndex = i;
    const strM = STR.exec(code);
    if (strM && strM.index === i) {
      out.push(span('str', escapeHtml(strM[0])));
      i = strM.index + strM[0].length;
      continue;
    }
    const numM = /^(0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:e[-+]?\d+)?)/.exec(code.slice(i));
    if (numM) { out.push(span('num', escapeHtml(numM[0]))); i += numM[0].length; continue; }
    const idM = /^([A-Za-z_$][\w$]*)/.exec(code.slice(i));
    if (idM) {
      const word = idM[1];
      const prev = code.slice(Math.max(0, i - 1), i);
      let cls = 't';
      if (kw.has(word)) cls = 'kw';
      else if (code[i + word.length] === '(') cls = 'fn';
      else if (/^[A-Z]/.test(word) || prev === '.') cls = 't';
      out.push(span(cls, escapeHtml(word)));
      i += word.length;
      continue;
    }
    out.push(escapeHtml(code[i]));
    i++;
  }
  return out.join('');
}

function basicHighlight(h) {
  return h
    .replace(/(\d+(?:\.\d+)?)/g, (m) => span('num', m))
    .replace(/(&quot;(?:[^&]|&(?!quot;))*&quot;)/g, (m) => span('str', m));
}

function markupPath(src, lang) {
  let html = escapeHtml(src);
  if (lang === 'css') return html.replace(/([a-zA-Z-]+)\s*:/g, (m, prop) => span('prop', prop) + ':');
  return html.replace(/(&lt;\/?)([a-zA-Z][\w:-]*)([^&]*?)(\/?&gt;)/g, (m, a, tag, rest, c) => {
    const attrs = rest.replace(/([a-zA-Z-]+)(=)(&quot;[^&]*&quot;)/g, (m2, an, eq, av) =>
      span('attr', an) + '=' + span('str', av));
    return span('t', a + tag) + attrs + span('t', c);
  });
}

function span(cls, text) {
  return `<span class="${CAT[cls] || 'tok-t'}">${text}</span>`;
}