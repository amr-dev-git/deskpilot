// DeskPilot line-command grammar, Windows-first key normalization, and instant command matcher.

export interface ParsedCommand {
  kind: 'command';
  verb: string;
  args: Record<string, unknown>;
  raw: string;
  index: number;
}

export interface RejectedCommand {
  kind: 'rejected';
  raw: string;
  reason: string;
  index: number;
}

export type ParsedItem = ParsedCommand | RejectedCommand;

export interface InstantIntent {
  kind: 'open' | 'type' | 'scroll' | 'press' | 'click';
  text?: string;
  dy?: number;
  keys?: string[];
  button?: 'left' | 'right' | 'middle';
  count?: number;
  lines: string[];
}

export const KEY_CODES: Record<string, number> = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12,
  w: 13, e: 14, r: 15, y: 16, t: 17, o: 31, u: 32, i: 34, p: 35, l: 37, j: 38,
  k: 40, n: 45, m: 46,
  1: 18, 2: 19, 3: 20, 4: 21, 6: 22, 5: 23, 9: 25, 7: 26, 8: 28, 0: 29,
  '=': 24, '+': 24, '-': 27, ']': 30, '[': 33, "'": 39, ';': 41, '\\': 42,
  ',': 43, '/': 44, '.': 47, '`': 50,
  return: 36, tab: 48, space: 49, delete: 51, escape: 53, forwarddelete: 117,
  home: 115, end: 119, pageup: 116, pagedown: 121, left: 123, right: 124,
  down: 125, up: 126, help: 114, capslock: 57,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100,
  f9: 101, f10: 109, f11: 103, f12: 111, volumeup: 72, volumedown: 73, mute: 74,
  cmd: 55, shift: 56, option: 58, control: 59, fn: 63,
  rightcmd: 54, rightshift: 60, rightoption: 61, rightcontrol: 62,
};

export const KEY_ALIASES: Record<string, string> = {
  command: 'cmd', meta: 'cmd', super: 'cmd', win: 'cmd', '⌘': 'cmd',
  rightwin: 'rightcmd', rightalt: 'rightoption', rightctrl: 'rightcontrol',
  alt: 'option', opt: 'option', '⌥': 'option',
  ctrl: 'control', ctl: 'control', '⌃': 'control', '⇧': 'shift',
  enter: 'return', ret: 'return', '↩': 'return', esc: 'escape',
  backspace: 'delete', bksp: 'delete', del: 'forwarddelete',
  pgup: 'pageup', pgdn: 'pagedown', page_up: 'pageup', page_down: 'pagedown',
  arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down',
  spacebar: 'space', minus: '-', equal: '=', equals: '=', comma: ',',
  period: '.', slash: '/', backslash: '\\', semicolon: ';', quote: "'",
  backtick: '`', grave: '`', plus: '+',
};

export const MODIFIERS = new Set([
  'cmd', 'shift', 'option', 'control', 'fn',
  'rightcmd', 'rightshift', 'rightoption', 'rightcontrol',
]);

export function normalizeKey(key: string): string | null {
  if (typeof key !== 'string') return null;
  const k = key.trim().toLowerCase();
  const mapped = KEY_ALIASES[k] ?? k;
  return Object.hasOwn(KEY_CODES, mapped) ? mapped : null;
}

export function parseCombo(combo: string): string[] | null {
  if (typeof combo !== 'string' || !combo.trim()) return null;
  const parts = combo.split('+').map((p) => normalizeKey(p));
  if (parts.some((p): p is null => p === null)) return null;
  return parts as string[];
}

export const DRAW_VERBS = new Set([
  'box', 'circle', 'ellipse', 'line', 'arrow', 'stroke',
  'step', 'label', 'card', 'text', 'pen', 'marker', 'erase', 'clear', 'answer',
]);
export const ALL_DRAW_VERBS = new Set([...DRAW_VERBS, 'highlight']);
export const VERBS = new Set([
  'move', 'click', 'double', 'drag', 'scroll', 'type', 'press', 'hold',
  'release', 'wait', 'inspect', 'say', 'done', 'task', 'note', 'point',
  'focus', 'open', 'ink', 'copy', ...ALL_DRAW_VERBS,
]);
export const VERB_ALIASES: Record<string, string> = {
  doubleclick: 'double', double_click: 'double', dblclick: 'double',
  rightclick: 'click', right_click: 'click',
  mouse_move: 'move', hover: 'move',
  key: 'press', hotkey: 'press', keypress: 'press',
  sleep: 'wait', finish: 'done', write: 'type',
  rect: 'box', rectangle: 'box', oval: 'ellipse', ring: 'circle',
};

export const ELEMENT_VERBS = new Set(['el_press', 'el_type', 'el_focus']);
export const MUTATING = new Set(['click', 'double', 'drag', 'type', 'press', 'hold', 'scroll', 'open', 'copy', ...ELEMENT_VERBS]);
export const SHOW_VERBS = new Set(['point_at', 'el_point', ...ALL_DRAW_VERBS]);
export const GUIDE_VERBS = new Set(['say', 'done', 'note', 'task', 'wait', 'inspect', ...SHOW_VERBS]);
export const STRING_VERBS = new Set(['type', 'say', 'done', 'note', 'point', 'open']);

export const MAX_WAIT_MS = 10_000;
export const MIN_COPY_PX = 8;
export const MAX_TYPE_CHARS = 2_000;
export const MAX_POINT_CHARS = 200;
export const MAX_OPEN_CHARS = 200;
export const MAX_LABEL_CHARS = 120;
export const MAX_ELEMENT_ID = 100_000;

export function quote(text: string): string {
  const s = String(text)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${s}"`;
}

function unquote(text: string): string {
  let s = text.trim();
  if (s.length >= 2 && s[0] === s[s.length - 1] && (s[0] === '"' || s[0] === "'")) {
    s = s.slice(1, -1);
    const out: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\' && i + 1 < s.length) {
        const nxt = s[i + 1];
        const map: Record<string, string> = { n: '\n', t: '\t', '"': '"', "'": "'", '\\': '\\' };
        out.push(map[nxt] ?? `\\${nxt}`);
        i++;
        continue;
      }
      out.push(ch);
    }
    return out.join('');
  }
  return s;
}

function unterminatedQuote(text: string): boolean {
  const s = text.trim();
  if (!s || (s[0] !== '"' && s[0] !== "'")) return false;
  for (let i = 1; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === s[0]) return false;
  }
  return true;
}

const SMART_MAP: Record<string, string> = { '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'" };
function cleanLine(line: string): string {
  let s = line.replace(/[“”„‘’]/g, (c) => SMART_MAP[c] || c).trim();
  s = s.replace(/^\s*(?:[-*•>]+\s*|\d+[.)]\s+|`+)?/, '');
  s = s.replace(/`+$/, '').trim();
  s = s.replace(/^([A-Za-z_]+)\((.*)\)\s*;?$/, '$1 $2');
  return s;
}

function nums(tokens: string[], n: number): number[] | null {
  if (tokens.length < n) return null;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!/^-?\d+(?:\.\d+)?$/.test(tokens[i])) return null;
    const val = Number(tokens[i]);
    if (!Number.isFinite(val) || val < -(2 ** 31) || val > 2 ** 31 - 1) return null;
    out.push(Math.round(val));
  }
  return out;
}

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const COMMON_TLDS = new Set([
  'com', 'org', 'net', 'io', 'ai', 'dev', 'app', 'run', 'co', 'edu', 'gov',
  'uk', 'de', 'fr', 'jp', 'ca', 'au', 'nl', 'se', 'ch', 'es', 'it', 'br', 'in', 'me', 'tv', 'gg', 'xyz',
]);

export function instantLink(name: string): string | null {
  const host = name.split(/[/#?]/, 1)[0];
  const colon = host.indexOf(':');
  const domain = colon >= 0 ? host.slice(0, colon) : host;
  const port = colon >= 0 ? host.slice(colon + 1) : '';
  const low = domain.toLowerCase();
  const dots = (low.match(/\./g) || []).length;
  let local = (low.startsWith('com.') || low.startsWith('org.') || low.startsWith('net.') || low.startsWith('io.')) && dots >= 2;
  local = local || /\.(?:app|exe|txt|md|pdf|docx|xlsx)$/.test(low);
  const tld = low.includes('.') ? low.slice(low.lastIndexOf('.') + 1) : '';
  if (!local && COMMON_TLDS.has(tld) && DOMAIN_RE.test(domain) && (!port || /^\d+$/.test(port))) {
    return `https://${name}`;
  }
  if (SCHEME_RE.test(name)) return name;
  return null;
}

export function linkError(name: string): string | null {
  const s = name.trim();
  if (!SCHEME_RE.test(s)) return null;
  const scheme = s.slice(0, s.indexOf(':')).toLowerCase();
  if (!['http', 'https', 'mailto'].includes(scheme)) {
    return 'open_scheme_refused: use an HTTP or HTTPS link or a mailto draft';
  }
  if (/[\s\\"<>]|%(?![0-9a-fA-F]{2})/.test(s)) {
    return 'open_invalid_url: check the address and encode spaces as %20';
  }
  try {
    const url = new URL(s);
    if (scheme === 'mailto') {
      if (s.slice(7).startsWith('//') || s.includes('#') || !/^[^@/:,;?&%]+@[\w.-]+$/.test(url.pathname)) {
        return 'open_invalid_url: check the address and encode spaces as %20';
      }
      for (const key of url.searchParams.keys()) {
        if (key.toLowerCase() !== 'subject' && key.toLowerCase() !== 'body') {
          return 'open_invalid_url: check the address and encode spaces as %20';
        }
      }
    } else if (!url.hostname || url.username || url.password || url.port === '0') {
      return 'open_invalid_url: check the address and encode spaces as %20';
    }
  } catch {
    return 'open_invalid_url: check the address and encode spaces as %20';
  }
  return null;
}

export function parseLine(
  line: string,
  opts: { width?: number | null; height?: number | null; index?: number; elements?: Record<string, Record<string, unknown>> | null } = {},
): ParsedItem | null {
  const { width = null, height = null, index = 0, elements = null } = opts;
  const s = cleanLine(line);
  if (!s || s.startsWith('#') || s.startsWith('//')) return null;
  const m = s.match(/^([A-Za-z_]+)\b(.*)$/s);
  if (!m) return null;
  const verbWord = m[1];
  const verbRaw = verbWord.toLowerCase();
  let verb = VERB_ALIASES[verbRaw] ?? verbRaw;
  let rest = m[2].trim();
  if (!VERBS.has(verb)) return null;
  const raw = s;
  const bad = (reason: string): RejectedCommand => ({ kind: 'rejected', raw, reason, index });
  const inBounds = (x: number, y: number) => (width == null || height == null ? x >= 0 && y >= 0 : x >= 0 && x < width && y >= 0 && y < height);

  if (verb === 'ink') {
    const sub = rest.match(/^([A-Za-z_]+)\b(.*)$/s);
    const sv = sub ? (VERB_ALIASES[sub[1].toLowerCase()] ?? sub[1].toLowerCase()) : '';
    if (!DRAW_VERBS.has(sv)) {
      return /^[A-Z]/.test(verbWord) ? null : bad('ink needs a shape: box, circle, arrow, line, pen, clear...');
    }
    verb = sv;
    rest = sub![2].trim();
  }

  if (verb === 'focus' || (['press', 'click', 'type', 'point'].includes(verb) && rest.startsWith('#'))) {
    const em = rest.match(/^#(\d{1,6})\b(.*)$/s);
    if (!em) return /^[A-Z]/.test(verbWord) ? null : bad(`${verb} needs #N (an element id from the table)`);
    const n = Number(em[1]);
    let tail = em[2].trim();
    if (n < 1 || n > MAX_ELEMENT_ID) return bad(`no element #${n} in the table`);
    let kind: string;
    let text: string | null = null;
    let label: string | null = null;
    if (verb === 'point') {
      if (tail.startsWith(':')) tail = tail.slice(1).trim();
      label = tail ? unquote(tail) : '';
      kind = 'el_point';
    } else if (verb === 'press' || verb === 'click') {
      if (verbRaw === 'rightclick' || verbRaw === 'right_click' || tail) {
        return bad('press #N takes no options; use coordinates for right or multiple clicks');
      }
      kind = 'el_press';
    } else if (verb === 'focus') {
      if (tail) return bad('focus #N takes no options');
      kind = 'el_focus';
    } else {
      if (tail.startsWith(':')) tail = tail.slice(1).trim();
      if (tail.length < 2 || (tail[0] !== '"' && tail[0] !== "'") || tail[tail.length - 1] !== tail[0]) {
        return bad('type #N needs quoted text: type #N "text"');
      }
      text = unquote(tail);
      if (!text) return bad('type needs text');
      if (text.length > MAX_TYPE_CHARS) return bad(`type text longer than ${MAX_TYPE_CHARS} chars`);
      kind = 'el_type';
    }
    if (!elements) return bad('no element table this turn; use coordinates');
    const el = elements[String(n)];
    if (!el || typeof el !== 'object') return bad(`no element #${n} in the table`);
    if (kind !== 'el_focus' && kind !== 'el_point' && el.enabled === false) return bad(`element #${n} is disabled`);
    const args: Record<string, unknown> = { el: n, element: el };
    let formatted = '';
    if (kind === 'el_point') {
      const fallback = String(el.title || el.label || '').slice(0, MAX_LABEL_CHARS);
      args.label = label || fallback;
      formatted = `point #${n}${label ? ` ${quote(label)}` : ''}`;
    } else if (text === null) {
      formatted = `${kind === 'el_focus' ? 'focus' : 'press'} #${n}`;
    } else {
      args.text = text;
      formatted = `type #${n} ${quote(text)}`;
    }
    return { kind: 'command', verb: kind, args, raw: formatted, index };
  }

  if (verb === 'point' && /^-?\d/.test(rest)) {
    const pm = rest.match(/^(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)(.*)$/s);
    const xy = pm ? nums([pm[1], pm[2]], 2) : null;
    if (!xy) return bad('point needs X Y: point X Y "label"');
    if (!inBounds(xy[0], xy[1])) return bad(`point ${xy[0]},${xy[1]} outside screenshot`);
    let tail = pm![3].trim();
    if (tail.startsWith(':')) tail = tail.slice(1).trim();
    const label = tail ? unquote(tail) : '';
    return { kind: 'command', verb: 'point_at', args: { x: xy[0], y: xy[1], label }, raw, index };
  }

  if (ALL_DRAW_VERBS.has(verb)) {
    return { kind: 'command', verb, args: { rest }, raw, index };
  }

  if (STRING_VERBS.has(verb)) {
    const quoted = rest.length >= 2 && (rest[0] === '"' || rest[0] === "'") && rest[rest.length - 1] === rest[0];
    if (!quoted && /^[A-Z]/.test(verbWord)) return null;
    if (rest.startsWith(':')) rest = rest.slice(1).trim();
    if (unterminatedQuote(rest)) return bad('unterminated quoted string');
    const text = unquote(rest);
    if (verb === 'type' && !text) return bad('type needs text');
    if (verb === 'type' && text.length > MAX_TYPE_CHARS) return bad(`type text longer than ${MAX_TYPE_CHARS} chars`);
    if (verb === 'point' && (!text.trim() || text.length > MAX_POINT_CHARS)) {
      return bad(`point needs one short instruction (1-${MAX_POINT_CHARS} printable chars)`);
    }
    if (verb === 'open') {
      if (!text.trim() || text.length > MAX_OPEN_CHARS) {
        return bad(`open needs an app, folder or link (1-${MAX_OPEN_CHARS} printable chars)`);
      }
      const err = linkError(text);
      if (err) return bad(err);
    }
    return { kind: 'command', verb, args: { text }, raw, index };
  }

  const tokens = rest.split(/[\s,]+/).filter(Boolean);

  if (verb === 'move' || verb === 'double') {
    const xy = nums(tokens, 2);
    if (!xy) return tokens.length && /^-?\d/.test(tokens[0]) ? bad(`${verb} needs X Y`) : null;
    if (!inBounds(xy[0], xy[1])) return bad(`point ${xy[0]},${xy[1]} outside screenshot`);
    return { kind: 'command', verb, args: { x: xy[0], y: xy[1] }, raw, index };
  }

  if (verb === 'click') {
    const xy = nums(tokens, 2);
    if (!xy) return tokens.length && /^-?\d/.test(tokens[0]) ? bad('click needs X Y') : null;
    if (!inBounds(xy[0], xy[1])) return bad(`point ${xy[0]},${xy[1]} outside screenshot`);
    let button: 'left' | 'right' | 'middle' = verbRaw === 'rightclick' || verbRaw === 'right_click' ? 'right' : 'left';
    let count = 1;
    for (const t of tokens.slice(2)) {
      const tl = t.toLowerCase();
      if (tl === 'left' || tl === 'right' || tl === 'middle') button = tl;
      else if (/^x[1-3]$/.test(tl)) count = Number(tl.slice(1));
      else return bad(`unknown click option ${JSON.stringify(t)}`);
    }
    return { kind: 'command', verb: 'click', args: { x: xy[0], y: xy[1], button, count }, raw, index };
  }

  if (verb === 'drag') {
    const v = nums(tokens, 4);
    if (!v) return bad('drag needs X1 Y1 X2 Y2');
    if (!inBounds(v[0], v[1]) || !inBounds(v[2], v[3])) return bad('drag point outside screenshot');
    return { kind: 'command', verb: 'drag', args: { x1: v[0], y1: v[1], x2: v[2], y2: v[3] }, raw, index };
  }

  if (verb === 'scroll') {
    const v = nums(tokens, 4);
    if (!v) return bad('scroll needs X Y DX DY');
    if (!inBounds(v[0], v[1])) return bad('scroll point outside screenshot');
    return { kind: 'command', verb: 'scroll', args: { x: v[0], y: v[1], dx: v[2], dy: v[3] }, raw, index };
  }

  if (verb === 'inspect' || verb === 'copy') {
    const v = nums(tokens, 4);
    if (!v) return bad(`${verb} needs X Y W H`);
    if (verb === 'inspect' && (v[2] <= 0 || v[3] <= 0)) return bad('inspect needs positive W H');
    if (verb === 'copy' && (v[2] < MIN_COPY_PX || v[3] < MIN_COPY_PX)) return bad(`copy needs W and H of at least ${MIN_COPY_PX}`);
    if (verb === 'copy' && !inBounds(v[0], v[1])) return bad('copy region starts outside screenshot');
    return { kind: 'command', verb, args: { x: v[0], y: v[1], w: v[2], h: v[3] }, raw, index };
  }

  if (verb === 'press') {
    if (!tokens.length) return bad('press needs KEY[+KEY]');
    const combo = rest.includes('+') ? parseCombo(rest.replace(/\s+/g, '')) : parseCombo(tokens[0]);
    if (!combo) return bad(`unknown key in ${JSON.stringify(rest)}`);
    return { kind: 'command', verb: 'press', args: { keys: combo }, raw, index };
  }

  if (verb === 'hold' || verb === 'release') {
    if (!tokens.length) return bad(`${verb} needs KEY`);
    if (tokens[0].toLowerCase() === 'mouse') {
      const button = tokens[1] ? tokens[1].toLowerCase() : 'left';
      if (!['left', 'right', 'middle'].includes(button)) return bad(`unknown mouse button ${tokens[1]}`);
      return { kind: 'command', verb, args: { key: 'mouse', button, modifier: false }, raw, index };
    }
    const key = normalizeKey(tokens[0]);
    if (!key) {
      if (verb === 'release' && tokens[0].toLowerCase() === 'all') {
        return { kind: 'command', verb: 'release', args: { key: 'all' }, raw, index };
      }
      return bad(`unknown key ${tokens[0]}`);
    }
    return { kind: 'command', verb, args: { key, modifier: MODIFIERS.has(key) }, raw, index };
  }

  if (verb === 'wait') {
    const v = nums(tokens, 1);
    if (!v) return bad('wait needs MS');
    if (v[0] < 0 || v[0] > MAX_WAIT_MS) return bad(`wait must be 0-${MAX_WAIT_MS} ms`);
    return { kind: 'command', verb: 'wait', args: { ms: v[0] }, raw, index };
  }

  if (verb === 'task') {
    const sp = rest.indexOf(' ');
    const sub = (sp >= 0 ? rest.slice(0, sp) : rest).toLowerCase();
    const tail = sp >= 0 ? rest.slice(sp + 1) : '';
    if (sub === 'add') {
      if (unterminatedQuote(tail)) return bad('unterminated quoted string');
      const text = unquote(tail);
      if (!text) return bad('task add needs text');
      return { kind: 'command', verb: 'task', args: { op: 'add', text }, raw, index };
    }
    if (sub === 'activate' || sub === 'done') {
      const tid = tail.trim().replace(/^"|"$/g, '');
      if (!/^[0-9]{1,18}$/.test(tid)) return bad(`task ${sub} needs a numeric ID`);
      return { kind: 'command', verb: 'task', args: { op: sub, id: Number(tid) }, raw, index };
    }
    return bad('task needs add|activate|done');
  }

  return null;
}

export function parseAll(
  text: string,
  opts: { width?: number | null; height?: number | null; elements?: Record<string, Record<string, unknown>> | null } = {},
): { items: ParsedItem[]; prose: string[] } {
  const lines = String(text || '').split('\n');
  const parsed: ParsedItem[] = [];
  const prose: string[] = [];
  let count = 0;
  for (let line of lines) {
    const stripped = line.trim();
    if (stripped.startsWith('```')) {
      const rest = stripped.replace(/^`+/, '').trim();
      if (!rest || (/^[A-Za-z0-9_-]+$/.test(rest) && !VERBS.has(rest.toLowerCase()))) continue;
      line = rest;
    }
    const item = parseLine(line, { ...opts, index: count });
    if (item === null) {
      if (stripped) prose.push(stripped);
      continue;
    }
    count++;
    parsed.push(item);
  }
  return { items: parsed, prose };
}

const TASKY_RE = /\b(and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if)\b|[,;:!?]/i;
const ARTICLE_RE = /^(a|an|the|my|some|this|that|new)\b/i;
const OPEN_NAME_RE = /^[\w .'&+~/-]+$/;
const POLITE_RE = /^(?:please\s+|hey\s+deskpilot[,\s]+|deskpilot[,\s]+|hey\s+freefall[,\s]+|can you\s+|could you\s+)+/i;
const PLEASE_SUFFIX_RE = /\splease[.!]*$/i;
const SCROLL_RE = /^scroll\s+(up|down)(?:\s+(?:by\s+)?(\d{1,3})(?:\s+(?:times|notches|steps|lines))?|\s+(a\s+(?:little\s+)?bit|a\s+little|a\s+lot|more))?$/i;
const TAB_RE = /^(?:(?:go|switch)\s+to\s+)?(?:the\s+)?(next|previous|prev)\s+tab$/i;
const ZOOM_RE = /^zoom\s+(in|out)$/i;
const CLICK_RE = /^(?:(double|right)[\s-]+)?click(?:\s+(?:here|there|it|that))?$/i;
const NOTCH_PX = 120;

export function matchInstant(
  text: string,
  opts: { platform?: 'windows' | 'macos' | 'linux'; width?: number; height?: number; pointer?: { x: number; y: number } | null } = {},
): InstantIntent | null {
  const { platform = 'windows', width = 1920, height = 1080, pointer = null } = opts;
  if (typeof text !== 'string' || text.trim().includes('\n') || text.length > MAX_TYPE_CHARS + 16) return null;
  const req = text.trim().replace(POLITE_RE, '').replace(PLEASE_SUFFIX_RE, '').replace(/,$/, '').trim();
  if (!req) return null;

  const openMatch = req.match(/^open\s+(.+)$/i);
  if (openMatch) {
    const rest = openMatch[1].trim();
    const quoted = rest.length >= 2 && (rest[0] === '"' || rest[0] === "'") && rest[rest.length - 1] === rest[0] ? rest.slice(1, -1) : null;
    if (quoted !== null || !/\s/.test(rest)) {
      let link = instantLink(quoted ?? rest);
      if (quoted === null && rest.endsWith('.') && !/[#?/]/.test(rest) && (!link || !link.startsWith('https://'))) {
        const retry = instantLink(rest.slice(0, -1));
        if (retry && retry.startsWith('https://')) link = retry;
      }
      if (link) return { kind: 'open', text: link, lines: [`open ${quote(link)}`] };
    }
  }

  const s = req.replace(/’/g, "'").replace(/[.!\s]+$/, '').trim();
  const low = s.toLowerCase();
  const vm = s.match(/^(\S+)(?:\s+(.*))?$/s);
  if (!vm) return null;
  const verb = vm[1].toLowerCase();
  const rest = (vm[2] || '').trim();

  const x = pointer?.x ?? Math.floor(width / 2);
  const y = pointer?.y ?? Math.floor(height / 2);

  if (verb === 'type' && rest) {
    const q = rest.length >= 2 && (rest[0] === '"' || rest[0] === "'") && rest[rest.length - 1] === rest[0] ? rest.slice(1, -1) : null;
    const body = q !== null ? q : rest;
    if (q === null && (ARTICLE_RE.test(body) || TASKY_RE.test(body))) return null;
    if (!body || body.length > MAX_TYPE_CHARS || body.includes('\n')) return null;
    return { kind: 'type', text: body, lines: [`type ${quote(body)}`] };
  }

  if (verb === 'open' && rest) {
    const name = rest
      .replace(/^(the|my)\s+/i, '')
      .replace(/\s(app|application)$/i, '')
      .replace(/\sfolder$/i, '')
      .trim();
    if (!name || name.length > 60 || name.split(/\s+/).length > 4 || !OPEN_NAME_RE.test(name) || ARTICLE_RE.test(name) || TASKY_RE.test(name)) {
      return null;
    }
    return { kind: 'open', text: name, lines: [`open ${quote(name)}`] };
  }

  const sm = low.match(SCROLL_RE);
  if (sm) {
    const sign = sm[1] === 'down' ? 1 : -1;
    let notches = 3;
    if (sm[2]) notches = Math.min(30, Math.max(1, Number(sm[2])));
    else if (sm[3]) notches = sm[3].includes('lot') ? 8 : sm[3] === 'more' ? 3 : 1;
    const dy = sign * notches * NOTCH_PX;
    return { kind: 'scroll', dy, lines: [`scroll ${x} ${y} 0 ${dy}`] };
  }

  const tm = low.match(TAB_RE);
  if (tm) {
    const keys = tm[1] === 'next' ? ['control', 'tab'] : ['control', 'shift', 'tab'];
    return { kind: 'press', keys, lines: [`press ${keys.join('+')}`] };
  }

  const zm = low.match(ZOOM_RE);
  if (zm) {
    const mod = platform === 'macos' ? 'cmd' : 'control';
    const keys = zm[1] === 'in' ? [mod, '='] : [mod, '-'];
    return { kind: 'press', keys, lines: [`press ${keys.join('+')}`] };
  }

  if (verb === 'press' && rest) {
    const chord = rest.replace(/^the\s+/i, '').replace(/\s(?:key|keys)$/i, '').trim();
    const words = chord.replace(/\+/g, ' ').split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 5) return null;
    const keys = parseCombo(words.join('+'));
    if (!keys) return null;
    return { kind: 'press', keys, lines: [`press ${keys.join('+')}`] };
  }

  const cm = low.match(CLICK_RE);
  if (cm) {
    const mod = cm[1]?.toLowerCase();
    if (mod === 'double') return { kind: 'click', count: 2, lines: [`double ${x} ${y}`] };
    if (mod === 'right') return { kind: 'click', button: 'right', lines: [`click ${x} ${y} right`] };
    return { kind: 'click', button: 'left', lines: [`click ${x} ${y}`] };
  }

  return null;
}
