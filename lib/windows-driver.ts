// Real Windows Win32 + UI Automation (UIA) desktop execution bridge.
// Runs only when process.platform === 'win32' and never executes raw shell interpolation.
// Every step is re-evaluated through DeskPilot's safety gate prior to Win32 dispatch.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MAX_TYPE_CHARS, MAX_WAIT_MS, linkError } from './commands.js';
import { evaluateCommand } from './safety.js';
import type { ExecutedStep, Mode } from './storage.js';

const execFileAsync = promisify(execFile);

export interface NativeStepResult {
  line: string;
  executed: boolean;
  simulated: boolean;
  reason: string;
}

export interface NativeBatchResult {
  platform: NodeJS.Platform;
  nativeAvailable: boolean;
  executedCount: number;
  simulatedCount: number;
  aborted: boolean;
  results: NativeStepResult[];
}

export interface UiaElementSnapshot {
  id: string;
  role: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface UiaWindowSnapshot {
  backend: string;
  focusedWindow: string;
  elements: UiaElementSnapshot[];
}

// Win32 Virtual-Key codes for normalized DeskPilot keys
const WIN32_VK_MAP: Record<string, number> = {
  a: 0x41, b: 0x42, c: 0x43, d: 0x44, e: 0x45, f: 0x46, g: 0x47, h: 0x48,
  i: 0x49, j: 0x4a, k: 0x4b, l: 0x4c, m: 0x4d, n: 0x4e, o: 0x4f, p: 0x50,
  q: 0x51, r: 0x52, s: 0x53, t: 0x54, u: 0x55, v: 0x56, w: 0x57, x: 0x58,
  y: 0x59, z: 0x5a,
  '0': 0x30, '1': 0x31, '2': 0x32, '3': 0x33, '4': 0x34,
  '5': 0x35, '6': 0x36, '7': 0x37, '8': 0x38, '9': 0x39,
  '=': 0xbb, '+': 0xbb, '-': 0xbd, ',': 0xbc, '.': 0xbe, '/': 0xbf,
  ';': 0xba, "'": 0xde, '[': 0xdb, ']': 0xdd, '\\': 0xdc, '`': 0xc0,
  return: 0x0d, tab: 0x09, space: 0x20, delete: 0x08, escape: 0x1b,
  forwarddelete: 0x2e, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22,
  left: 0x25, up: 0x26, right: 0x27, down: 0x28, capslock: 0x14,
  f1: 0x70, f2: 0x71, f3: 0x72, f4: 0x73, f5: 0x74, f6: 0x75,
  f7: 0x76, f8: 0x77, f9: 0x78, f10: 0x79, f11: 0x7a, f12: 0x7b,
  volumeup: 0xaf, volumedown: 0xae, mute: 0xad,
  shift: 0xa0, rightshift: 0xa1,
  control: 0xa2, rightcontrol: 0xa3,
  option: 0xa4, rightoption: 0xa5,
  cmd: 0x5b, rightcmd: 0x5c,
};

const WINDOWS_APP_ALIASES: Record<string, string> = {
  'windows terminal': 'wt.exe',
  terminal: 'wt.exe',
  powershell: 'powershell.exe',
  'microsoft edge': 'msedge.exe',
  edge: 'msedge.exe',
  chrome: 'chrome.exe',
  'google chrome': 'chrome.exe',
  notepad: 'notepad.exe',
  calculator: 'calc.exe',
  calc: 'calc.exe',
  'file explorer': 'explorer.exe',
  explorer: 'explorer.exe',
  directory: 'explorer.exe',
  paint: 'mspaint.exe',
  settings: 'ms-settings:',
  'task manager': 'taskmgr.exe',
  'vs code': 'code.exe',
  vscode: 'code.exe',
};

const SAFE_APP_NAME_RE = /^[A-Za-z0-9._ -]{1,64}$/;

let abortedFlag = false;
let runningBatch = false;

export function isWindowsNativeAvailable(): boolean {
  return process.platform === 'win32';
}

export function getNativeWindowsStatus() {
  return {
    available: isWindowsNativeAvailable(),
    platform: process.platform,
    driver: isWindowsNativeAvailable() ? 'win32-uia-sendinput' : 'stage-preview',
    active: runningBatch,
    aborted: abortedFlag,
  };
}

export async function triggerEmergencyStop(): Promise<{ stopped: boolean; platform: NodeJS.Platform }> {
  abortedFlag = true;
  if (!isWindowsNativeAvailable()) {
    return { stopped: true, platform: process.platform };
  }
  try {
    await runStaticPowerShell({ action: 'release_all' });
  } catch {
    // Best-effort modifier key release
  }
  return { stopped: true, platform: process.platform };
}

function clampCoord(val: unknown): number {
  const n = Math.round(Number(val) || 0);
  return Math.max(0, Math.min(16384, n));
}

function clampDelta(val: unknown): number {
  const n = Math.round(Number(val) || 0);
  return Math.max(-4800, Math.min(4800, n));
}

function resolveOpenTarget(rawTarget: string): string | null {
  const trimmed = String(rawTarget || '').trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    if (linkError(trimmed) !== null) return null;
    try {
      const parsed = new URL(trimmed);
      if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }

  const alias = WINDOWS_APP_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias;

  if (!SAFE_APP_NAME_RE.test(trimmed) || trimmed.includes('..')) {
    return null;
  }
  return trimmed;
}

// Constant PowerShell runner reading structured JSON strictly from $env:DESKPILOT_CMD_JSON.
// Never uses string interpolation or Invoke-Expression.
const STATIC_POWERSHELL_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class DeskPilotWin32 {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public InputUnion u;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  public static void SendUnicodeText(string text) {
    if (string.IsNullOrEmpty(text)) return;
    var inputs = new INPUT[text.Length * 2];
    int idx = 0;
    foreach (char ch in text) {
      inputs[idx++] = new INPUT {
        type = 1,
        u = new InputUnion {
          ki = new KEYBDINPUT { wVk = 0, wScan = (ushort)ch, dwFlags = 0x0004, time = 0, dwExtraInfo = IntPtr.Zero }
        }
      };
      inputs[idx++] = new INPUT {
        type = 1,
        u = new InputUnion {
          ki = new KEYBDINPUT { wVk = 0, wScan = (ushort)ch, dwFlags = 0x0004 | 0x0002, time = 0, dwExtraInfo = IntPtr.Zero }
        }
      };
    }
    SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
  }
}
"@

$rawJson = $env:DESKPILOT_CMD_JSON
if ([string]::IsNullOrWhiteSpace($rawJson)) { exit 0 }
$cmd = $rawJson | ConvertFrom-Json

switch ($cmd.action) {
  'move' {
    [DeskPilotWin32]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null
  }
  'click' {
    [DeskPilotWin32]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null
    $down = 0x0002; $up = 0x0004
    if ($cmd.button -eq 'right') { $down = 0x0008; $up = 0x0010 }
    elseif ($cmd.button -eq 'middle') { $down = 0x0020; $up = 0x0040 }
    $count = [Math]::Max(1, [Math]::Min(3, [int]$cmd.count))
    for ($i = 0; $i -lt $count; $i++) {
      [DeskPilotWin32]::mouse_event([uint32]$down, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 18
      [DeskPilotWin32]::mouse_event([uint32]$up, 0, 0, 0, [UIntPtr]::Zero)
      if ($i -lt $count - 1) { Start-Sleep -Milliseconds 50 }
    }
  }
  'drag' {
    $x1 = [int]$cmd.x1; $y1 = [int]$cmd.y1; $x2 = [int]$cmd.x2; $y2 = [int]$cmd.y2
    [DeskPilotWin32]::SetCursorPos($x1, $y1) | Out-Null
    Start-Sleep -Milliseconds 25
    [DeskPilotWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
    for ($s = 1; $s -le 10; $s++) {
      $nx = [int]($x1 + (($x2 - $x1) * $s / 10.0))
      $ny = [int]($y1 + (($y2 - $y1) * $s / 10.0))
      [DeskPilotWin32]::SetCursorPos($nx, $ny) | Out-Null
      Start-Sleep -Milliseconds 12
    }
    [DeskPilotWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  }
  'scroll' {
    [DeskPilotWin32]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null
    $dy = [int]$cmd.dy
    $dx = [int]$cmd.dx
    if ($dy -ne 0) {
      [DeskPilotWin32]::mouse_event(0x0800, 0, 0, (-1 * $dy), [UIntPtr]::Zero)
    }
    if ($dx -ne 0) {
      [DeskPilotWin32]::mouse_event(0x1000, 0, 0, $dx, [UIntPtr]::Zero)
    }
  }
  'type' {
    [DeskPilotWin32]::SendUnicodeText([string]$cmd.text)
  }
  'press' {
    $vks = @($cmd.vks)
    foreach ($vk in $vks) {
      [DeskPilotWin32]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 10
    }
    for ($i = $vks.Count - 1; $i -ge 0; $i--) {
      [DeskPilotWin32]::keybd_event([byte]$vks[$i], 0, 0x0002, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 8
    }
  }
  'release_all' {
    foreach ($vk in @(0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C)) {
      [DeskPilotWin32]::keybd_event([byte]$vk, 0, 0x0002, [UIntPtr]::Zero)
    }
  }
  'open' {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = [string]$cmd.target
    $psi.UseShellExecute = $true
    [System.Diagnostics.Process]::Start($psi) | Out-Null
  }
}
`;

const STATIC_UIA_SNAPSHOT_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
$focused = [System.Windows.Automation.AutomationElement]::FocusedElement
$title = 'Windows Desktop'
$root = $focused
while ($root -ne $null) {
  $parent = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($root)
  if ($parent -eq $null -or $parent -eq [System.Windows.Automation.AutomationElement]::RootElement) {
    break
  }
  $root = $parent
}
if ($root -ne $null -and $root.Current.Name) {
  $title = [string]$root.Current.Name
}
$items = @()
if ($root -ne $null) {
  $cond = [System.Windows.Automation.Condition]::TrueCondition
  $children = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
  $limit = [Math]::Min($children.Count, 24)
  for ($i = 0; $i -lt $limit; $i++) {
    $el = $children[$i]
    $rect = $el.Current.BoundingRectangle
    if ($rect.Width -gt 0 -and $rect.Height -gt 0 -and -not [double]::IsInfinity($rect.X)) {
      $items += [PSCustomObject]@{
        id = "uia_$($i + 1)"
        role = [string]$el.Current.ControlType.ProgrammaticName.Replace('ControlType.', '')
        title = [string]$el.Current.Name
        x = [int][Math]::Round($rect.X)
        y = [int][Math]::Round($rect.Y)
        w = [int][Math]::Round($rect.Width)
        h = [int][Math]::Round($rect.Height)
      }
    }
  }
}
@{ focusedWindow = $title; elements = $items } | ConvertTo-Json -Depth 4 -Compress
`;

async function runStaticPowerShell(payload: Record<string, unknown>): Promise<string> {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', STATIC_POWERSHELL_SCRIPT],
    {
      env: {
        ...process.env,
        DESKPILOT_CMD_JSON: JSON.stringify(payload),
      },
      windowsHide: true,
      timeout: 12000,
    },
  );
  return stdout;
}

export async function captureWindowsUiaSnapshot(): Promise<UiaWindowSnapshot | null> {
  if (!isWindowsNativeAvailable()) return null;
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', STATIC_UIA_SNAPSHOT_SCRIPT],
      {
        windowsHide: true,
        timeout: 4000,
      },
    );
    const parsed = JSON.parse(stdout || '{}') as {
      focusedWindow?: string;
      elements?: UiaElementSnapshot[];
    };
    return {
      backend: 'windows-uia-live',
      focusedWindow: parsed.focusedWindow || 'Windows Desktop',
      elements: Array.isArray(parsed.elements) ? parsed.elements : [],
    };
  } catch {
    return null;
  }
}

export async function executeStepOnWindows(
  step: ExecutedStep,
  opts: { mode: Mode; confirmations: boolean; confirmApproved?: boolean },
): Promise<NativeStepResult> {
  const verdict = evaluateCommand(step.command, {
    mode: opts.mode,
    confirmations: opts.confirmations,
    platform: 'windows',
  });

  if (verdict.action === 'deny') {
    return { line: step.line, executed: false, simulated: false, reason: verdict.reason };
  }
  if (verdict.action === 'confirm' && !opts.confirmApproved) {
    return { line: step.line, executed: false, simulated: false, reason: `Awaiting confirmation: ${verdict.reason}` };
  }
  if (opts.mode === 'dry-run' || opts.mode === 'guide') {
    return { line: step.line, executed: false, simulated: true, reason: `${opts.mode} mode never sends OS input` };
  }
  if (!isWindowsNativeAvailable()) {
    return {
      line: step.line,
      executed: false,
      simulated: true,
      reason: 'Preview host (install DeskPilot Windows Desktop for live Win32 execution)',
    };
  }
  if (step.command.kind !== 'command' || !step.command.verb) {
    return { line: step.line, executed: false, simulated: false, reason: 'Unexecutable command item' };
  }

  const verb = step.command.verb;
  const args = step.command.args || {};

  if (verb === 'say' || verb === 'done' || verb === 'note' || verb === 'task' || verb === 'point' || verb === 'point_at') {
    return { line: step.line, executed: true, simulated: false, reason: 'UI/voice feedback step' };
  }

  if (verb === 'wait') {
    const ms = Math.max(0, Math.min(MAX_WAIT_MS, Math.round(Number(args.ms) || 0)));
    await new Promise((r) => setTimeout(r, ms));
    return { line: step.line, executed: true, simulated: false, reason: `Waited ${ms} ms` };
  }

  if (verb === 'move') {
    await runStaticPowerShell({ action: 'move', x: clampCoord(args.x), y: clampCoord(args.y) });
    return { line: step.line, executed: true, simulated: false, reason: 'Moved Windows cursor' };
  }

  if (verb === 'click' || verb === 'double') {
    const button = args.button === 'right' || args.button === 'middle' ? args.button : 'left';
    const count = verb === 'double' ? 2 : Math.max(1, Math.min(3, Math.round(Number(args.count) || 1)));
    await runStaticPowerShell({
      action: 'click',
      x: clampCoord(args.x),
      y: clampCoord(args.y),
      button,
      count,
    });
    return { line: step.line, executed: true, simulated: false, reason: `Sent Windows ${button} click x${count}` };
  }

  if (verb === 'drag') {
    await runStaticPowerShell({
      action: 'drag',
      x1: clampCoord(args.x1),
      y1: clampCoord(args.y1),
      x2: clampCoord(args.x2),
      y2: clampCoord(args.y2),
    });
    return { line: step.line, executed: true, simulated: false, reason: 'Dragged pointer on Windows' };
  }

  if (verb === 'scroll') {
    await runStaticPowerShell({
      action: 'scroll',
      x: clampCoord(args.x),
      y: clampCoord(args.y),
      dx: clampDelta(args.dx),
      dy: clampDelta(args.dy),
    });
    return { line: step.line, executed: true, simulated: false, reason: 'Scrolled active Windows viewport' };
  }

  if (verb === 'type') {
    const text = String(args.text || '').slice(0, MAX_TYPE_CHARS);
    if (!text) return { line: step.line, executed: false, simulated: false, reason: 'Empty type text' };
    await runStaticPowerShell({ action: 'type', text });
    return { line: step.line, executed: true, simulated: false, reason: `Typed ${text.length} chars via Win32 SendInput` };
  }

  if (verb === 'press') {
    const keys = Array.isArray(args.keys) ? args.keys.map(String) : [];
    const vks = keys.map((k) => WIN32_VK_MAP[k]).filter((v): v is number => typeof v === 'number');
    if (!vks.length || vks.length !== keys.length) {
      return { line: step.line, executed: false, simulated: false, reason: 'Unsupported key in Win32 key map' };
    }
    await runStaticPowerShell({ action: 'press', vks });
    return { line: step.line, executed: true, simulated: false, reason: `Pressed ${keys.join('+')}` };
  }

  if (verb === 'open') {
    const target = resolveOpenTarget(String(args.text || ''));
    if (!target) {
      return { line: step.line, executed: false, simulated: false, reason: 'Refused unsafe or unknown launch target' };
    }
    await runStaticPowerShell({ action: 'open', target });
    return { line: step.line, executed: true, simulated: false, reason: `Launched ${target}` };
  }

  return { line: step.line, executed: false, simulated: true, reason: `Preview step (${verb})` };
}

export async function executeWindowsSteps(
  steps: ExecutedStep[],
  opts: { mode: Mode; confirmations: boolean; confirmApproved?: boolean },
): Promise<NativeBatchResult> {
  abortedFlag = false;
  runningBatch = true;
  const results: NativeStepResult[] = [];
  let executedCount = 0;
  let simulatedCount = 0;

  try {
    for (const step of steps) {
      if (abortedFlag) break;
      const res = await executeStepOnWindows(step, opts);
      results.push(res);
      if (res.executed) executedCount++;
      else if (res.simulated) simulatedCount++;
    }
  } finally {
    runningBatch = false;
  }

  return {
    platform: process.platform,
    nativeAvailable: isWindowsNativeAvailable(),
    executedCount,
    simulatedCount,
    aborted: abortedFlag,
    results,
  };
}
