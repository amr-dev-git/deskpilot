// DeskPilot Safety Gate: allow / confirm / deny every command before it runs.
// Windows-first defaults with macOS/Linux support.

import { GUIDE_VERBS, MUTATING, type ParsedItem } from './commands.js';

export interface SafetyVerdict {
  action: 'allow' | 'confirm' | 'deny';
  reason: string;
  risk: number;
  backend: string;
  fast?: boolean;
  decision_ms: number;
}

export const RISKY_RE = /\b(send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\s+(?:the\s+)?(?:trash|recycle\s+bin)|permanently|uninstall(?:s|ing)?|format|rm\s+-rf|drop\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|payments?|checkout|plac(?:e|es|ing)\s+(?:an?\s+|the\s+|your\s+)?orders?|order\s+now|transfer(?:s|ring)?|wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\s+keys?|unsubscrib(?:e|es|ing)|sign(?:s|ing)?[\s-]*in|log(?:s|ging)?[\s-]*in|logins?|resend(?:s|ing)?|cancel(?:s|ing|ling)?\s+(?:my\s+|the\s+|your\s+)?(?:subscriptions?|membership|plan|account|order))\b/i;

export const BACKS_OUT_RE = /^(cancel|no|not now|don['’]?t\b.*|keep\b.*|close|back|dismiss|never mind)$/i;

export const DENY_TEXT_RE = /(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|\b(?:curl|wget)\b[^\r\n]*?(?:\||>\()\s*(?:(?:ba|z|da|k|a|c|tc|mk|ya)?sh|fish|\$SHELL|python[0-9.]*|perl|ruby|node)\b|\bdiskutil\s+erase|csrutil\s+disable)/i;

export const WINDOWS_DENY_TEXT_RE = /(?:^|[;&|({'\r\n"]|\b(?:cmd|powershell|pwsh)(?:\.exe)?\s+[^\r\n]*?)\s*(?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|remove-item|clear-disk|initialize-disk|format-volume|remove-partition|stop-computer|restart-computer|invoke-expression|iex)\b|\b(?:set|add)-mppreference\b[^\r\n]*?-(?:d\w+|exclusion\w+)|\breg(?:\.exe)?\s+(?:delete|import|restore)\b|\bpowershell(?:\.exe)?\s+[^\r\n]*?-e(?:c|nc|ncodedcommand)?\b/i;

const CLOSE_COMBOS = [new Set(['cmd', 'q']), new Set(['cmd', 'w'])];
const WINDOWS_CLOSE_COMBOS = [
  new Set(['option', 'f4']),
  new Set(['control', 'f4']),
  new Set(['control', 'w']),
  new Set(['control', 'q']),
];
const WINDOWS_SYSTEM_COMBOS = [new Set(['cmd', 'r']), new Set(['cmd', 'l'])];
const CONFIRM_COMBOS = [
  new Set(['cmd', 'delete']),
  new Set(['cmd', 'shift', 'delete']),
  new Set(['cmd', 'option', 'delete']),
  new Set(['shift', 'forwarddelete']),
];
const SEND_COMBOS = [
  new Set(['cmd', 'return']),
  new Set(['cmd', 'shift', 'd']),
  new Set(['control', 'return']),
  new Set(['option', 's']),
];
const SAFE_COMBOS = [
  new Set(['control', 'l']), new Set(['control', 't']), new Set(['control', 'f']), new Set(['control', 'c']),
  new Set(['control', 'a']), new Set(['control', 'z']), new Set(['control', 'r']), new Set(['control', '=']),
  new Set(['control', '-']), new Set(['shift', 'tab']), new Set(['control', 'tab']), new Set(['control', 'shift', 'tab']),
  new Set(['cmd', 'l']), new Set(['cmd', 't']), new Set(['cmd', 'f']), new Set(['cmd', 'c']),
  new Set(['cmd', 'a']), new Set(['cmd', 'z']), new Set(['cmd', 'space']), new Set(['cmd', 'tab']),
];
const SAFE_KEYS = new Set(['up', 'down', 'left', 'right', 'tab', 'escape', 'pageup', 'pagedown', 'home', 'end']);

function isSubset(small: Set<string>, big: Set<string>): boolean {
  for (const item of small) {
    if (!big.has(item)) return false;
  }
  return true;
}

function normalizeForDeny(text: string): string {
  return String(text || '')
    .replace(/\$\{IFS\}|\$IFS/g, ' ')
    .replace(/\\\r?\n/g, ' ')
    .replace(/(['"])([\w./-]*)\1/g, '$2')
    .replace(/\\(?=[A-Za-z0-9])/g, '');
}

export function evaluateCommand(
  cmd: ParsedItem | null,
  opts: { mode?: string; confirmations?: boolean; platform?: string } = {},
): SafetyVerdict {
  const { mode = 'background', confirmations = true, platform = 'windows' } = opts;
  const t0 = performance.now();

  if (!cmd || cmd.kind === 'rejected') {
    return { action: 'deny', reason: cmd?.reason || 'invalid command', risk: 1, backend: 'local', decision_ms: 0 };
  }

  if (mode === 'guide' && !GUIDE_VERBS.has(cmd.verb)) {
    return {
      action: 'deny',
      reason: `Guide mode shows and points; ${cmd.verb} is refused`,
      risk: 1,
      backend: 'local',
      decision_ms: Number((performance.now() - t0).toFixed(2)),
    };
  }

  if (!MUTATING.has(cmd.verb)) {
    return {
      action: 'allow',
      reason: 'non-mutating command',
      risk: 0,
      backend: 'local',
      decision_ms: Number((performance.now() - t0).toFixed(2)),
    };
  }

  if (cmd.verb === 'type' || cmd.verb === 'el_type') {
    const text = String(cmd.args.text || '');
    const norm = normalizeForDeny(text);
    const strippedCaret = text.replace(/(?<!["'/])\^/g, '');
    if (
      DENY_TEXT_RE.test(text) ||
      DENY_TEXT_RE.test(norm) ||
      WINDOWS_DENY_TEXT_RE.test(text) ||
      WINDOWS_DENY_TEXT_RE.test(strippedCaret)
    ) {
      return {
        action: 'deny',
        reason: 'blocked dangerous shell or PowerShell command text',
        risk: 1,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (/\b(?:deskpilot|freefall)(?:-client)?\s+(?:run|serve|connect|mcp)\b/i.test(norm)) {
      const checksOff = /--y[\w-]*|--no-c[\w-]*|--confirmations[\s=]+off/i.test(norm);
      return {
        action: checksOff ? 'deny' : confirmations ? 'confirm' : 'allow',
        reason: checksOff ? 'cannot start DeskPilot agent with safety checks disabled' : 'starts another DeskPilot agent',
        risk: checksOff ? 1 : 0.8,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (/[\n\r]/.test(text)) {
      return {
        action: confirmations ? 'confirm' : 'allow',
        reason: 'typed text contains a line break that may submit or send',
        risk: 0.75,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
  }

  if (cmd.verb === 'press') {
    const keys = new Set((cmd.args.keys as string[]) || []);
    const closeSet = platform === 'macos' ? CLOSE_COMBOS : [...CLOSE_COMBOS, ...WINDOWS_CLOSE_COMBOS];
    if (closeSet.some((c) => isSubset(c, keys))) {
      return {
        action: 'confirm',
        reason: 'quits app or closes window/tab',
        risk: 0.9,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (platform === 'windows' && WINDOWS_SYSTEM_COMBOS.some((c) => isSubset(c, keys))) {
      return {
        action: confirmations ? 'confirm' : 'allow',
        reason: 'opens Windows Run dialog or locks PC',
        risk: 0.85,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (CONFIRM_COMBOS.some((c) => isSubset(c, keys))) {
      return {
        action: confirmations ? 'confirm' : 'allow',
        reason: 'deletes files or items permanently',
        risk: 0.9,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (SEND_COMBOS.some((c) => isSubset(c, keys))) {
      return {
        action: confirmations ? 'confirm' : 'allow',
        reason: 'send shortcut',
        risk: 0.85,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (keys.size === 1 && SAFE_KEYS.has([...keys][0])) {
      return {
        action: 'allow',
        reason: 'safe navigation key',
        risk: 0,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (SAFE_COMBOS.some((c) => c.size === keys.size && isSubset(c, keys))) {
      return {
        action: 'allow',
        reason: 'safe navigation/clipboard shortcut',
        risk: 0,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
  }

  const el = cmd.args.element as Record<string, unknown> | undefined;
  if (el) {
    const names = [el.title, el.label, el.placeholder, el.help, el.id].filter(
      (v): v is string => typeof v === 'string' && Boolean(v.trim()),
    );
    const riskyName = names.find((n) => RISKY_RE.test(n));
    if (riskyName && !BACKS_OUT_RE.test(riskyName.trim())) {
      return {
        action: confirmations ? 'confirm' : 'allow',
        reason: `element "${riskyName}" matches sensitive action word`,
        risk: 0.85,
        backend: 'local',
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
    if (cmd.verb === 'el_type' && ['AXTextField', 'AXSearchField', 'field'].includes(String(el.role || ''))) {
      return {
        action: 'allow',
        reason: 'fast path: plain line into named text field',
        risk: 0.05,
        backend: 'local',
        fast: true,
        decision_ms: Number((performance.now() - t0).toFixed(2)),
      };
    }
  }

  if (RISKY_RE.test(cmd.raw)) {
    return {
      action: confirmations ? 'confirm' : 'allow',
      reason: 'command matches sensitive action heuristic',
      risk: 0.8,
      backend: 'local',
      decision_ms: Number((performance.now() - t0).toFixed(2)),
    };
  }

  return {
    action: 'allow',
    reason: mode === 'dry-run' ? 'dry-run simulation' : 'passed safety gate',
    risk: 0.1,
    backend: 'local',
    decision_ms: Number((performance.now() - t0).toFixed(2)),
  };
}
