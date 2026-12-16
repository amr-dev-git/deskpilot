import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Terminal,
  Globe,
  Monitor,
  X,
  Minus,
  Square,
  MousePointer2,
  Play,
  Send,
  Trash2,
  Eraser,
} from 'lucide-react';
import type { ActionHistoryEntry, Mode, Platform } from '../types';
import { DeskPilotBuddy, type BuddyState } from './DeskPilotBuddy';

type TargetAppView = 'directory' | 'terminal' | 'edge' | 'screen';

interface DesktopStageProps {
  mode: Mode;
  platform: Platform;
  buddyState: BuddyState;
  activeTask: ActionHistoryEntry | null;
  pendingConfirm: ActionHistoryEntry | null;
  previewState: BuddyState | null;
  onSelectPreviewState: (state: BuddyState | null) => void;
  onConfirmHistory: (id: number, allow: boolean) => Promise<void>;
  onRunTask: (text: string, mode: Mode, platform: Platform) => Promise<ActionHistoryEntry | null>;
}

interface PersonRow {
  initials: string;
  color: string;
  name: string;
  role: string;
  company: string;
  group: 'Team' | 'Clients' | 'Partners';
  favorite?: boolean;
  recent?: boolean;
}

const DIRECTORY_PEOPLE: PersonRow[] = [
  { initials: 'AO', color: 'bg-amber-600', name: 'Amara Okafor', role: 'Head of Partnerships', company: 'Lumen', group: 'Partners', favorite: true },
  { initials: 'BH', color: 'bg-blue-600', name: 'Ben Haddad', role: 'Engineer', company: 'Kitehouse', group: 'Team', recent: true },
  { initials: 'CM', color: 'bg-violet-600', name: 'Chloe Martin', role: 'Designer', company: 'Northwind', group: 'Team', favorite: true },
  { initials: 'DR', color: 'bg-emerald-600', name: 'Daniel Ruiz', role: 'Sales', company: 'Fieldline', group: 'Clients', recent: true },
  { initials: 'JL', color: 'bg-orange-600', name: 'Jev Lindqvist', role: 'Research lead', company: 'Kitehouse', group: 'Team', favorite: true, recent: true },
  { initials: 'MS', color: 'bg-yellow-600', name: 'Mira Sato', role: 'Product', company: 'Lumen', group: 'Partners' },
  { initials: 'NB', color: 'bg-slate-600', name: 'Noah Becker', role: 'Finance', company: 'Fieldline', group: 'Clients' },
  { initials: 'PS', color: 'bg-rose-600', name: 'Priya Shah', role: 'Operations', company: 'Northwind', group: 'Clients' },
];

const BUDDY_STATE_CARDS: { state: BuddyState; label: string; badge: string; desc: string }[] = [
  { state: 'idle', label: 'Idle', badge: 'Waiting', desc: 'Follows your cursor' },
  { state: 'listening', label: 'Listening', badge: 'Listening', desc: 'Rings follow your voice' },
  { state: 'thinking', label: 'Thinking', badge: 'Thinking', desc: 'A light shimmer' },
  { state: 'working', label: 'Working', badge: 'Working', desc: 'Flies, leaves a trail' },
  { state: 'paused', label: 'Paused', badge: 'Paused', desc: 'Amber and still' },
  { state: 'error', label: 'Error', badge: 'Blocked', desc: 'One shake, plain words' },
  { state: 'done', label: 'Done', badge: 'Done', desc: 'Landed, verified' },
];

export const DesktopStage: React.FC<DesktopStageProps> = ({
  mode,
  platform,
  buddyState,
  activeTask,
  pendingConfirm,
  previewState,
  onSelectPreviewState,
  onConfirmHistory,
  onRunTask,
}) => {
  const [countdown, setCountdown] = useState(30);
  const [manualTab, setManualTab] = useState<TargetAppView | null>(null);
  const [directoryGroup, setDirectoryGroup] = useState<string>('All People');
  const [directorySearchInput, setDirectorySearchInput] = useState('');
  const [selectedPerson, setSelectedPerson] = useState<PersonRow | null>(null);
  const [terminalInput, setTerminalInput] = useState('');
  const [terminalLines, setTerminalLines] = useState<{ cmd: string; out: string }[]>([
    { cmd: 'node -v', out: 'v22.24.0' },
  ]);
  const [edgeTab, setEdgeTab] = useState<'release' | 'privacy'>('release');
  const [windowMinimized, setWindowMinimized] = useState(false);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [annotationsCleared, setAnnotationsCleared] = useState(false);

  // Live Screen Capture (getDisplayMedia)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [screenActive, setScreenActive] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingConfirm) {
      setCountdown(30);
      return;
    }
    setCountdown(30);
    const id = window.setInterval(() => {
      setCountdown((c) => (c > 1 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [pendingConfirm?.id]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Infer which simulated Windows app window matches the latest task
  const inferredApp: TargetAppView = useMemo(() => {
    if (!activeTask) return 'directory';
    const low = activeTask.text.toLowerCase();
    if (low.includes('terminal') || low.includes('node') || low.includes('powershell') || low.includes('cmd')) {
      return 'terminal';
    }
    if (low.includes('edge') || low.includes('browser') || low.includes('release notes') || low.includes('control+f')) {
      return 'edge';
    }
    return 'directory';
  }, [activeTask]);

  const currentApp = manualTab ?? inferredApp;

  useEffect(() => {
    setManualTab(null);
    setAnnotationsCleared(false);
    setWindowMinimized(false);
  }, [activeTask?.id]);

  // Extract typed text / search query from latest executed steps
  const typedText = useMemo(() => {
    if (!activeTask) return '';
    const typeStep = activeTask.steps.find((s) => s.command.kind === 'command' && s.command.verb === 'type');
    if (typeStep && typeStep.command.kind === 'command') {
      return String(typeStep.command.args?.text || '');
    }
    return '';
  }, [activeTask]);

  const hasDrawAnnotation = useMemo(() => {
    if (annotationsCleared) return false;
    if (mode === 'guide') return true;
    return Boolean(activeTask?.steps.some((s) => s.line.startsWith('ink ') || s.line.startsWith('point ')));
  }, [activeTask, mode, annotationsCleared]);

  const activeQuery = directorySearchInput.trim() || (currentApp === 'directory' && activeTask?.status !== 'denied' ? typedText : '');

  const filteredPeople = useMemo(() => {
    return DIRECTORY_PEOPLE.filter((p) => {
      if (directoryGroup === 'Favorites' && !p.favorite) return false;
      if (directoryGroup === 'Recently Added' && !p.recent) return false;
      if (['Team', 'Clients', 'Partners'].includes(directoryGroup) && p.group !== directoryGroup) return false;
      if (!activeQuery) return true;
      const q = activeQuery.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q)
      );
    });
  }, [directoryGroup, activeQuery]);

  const effectiveBuddy: BuddyState = previewState ?? buddyState;

  const buddyCoords = useMemo(() => {
    if (pendingConfirm) return { x: 74, y: 31 };
    if (hasDrawAnnotation) return { x: 46, y: 29 };
    if (effectiveBuddy === 'idle') return { x: 64, y: 42 };
    if (currentApp === 'terminal') return { x: 54, y: 44 };
    if (currentApp === 'edge') return { x: 68, y: 31 };
    if (typedText) return { x: 46, y: 31 };
    return { x: 56, y: 36 };
  }, [pendingConfirm, hasDrawAnnotation, effectiveBuddy, currentApp, typedText]);

  const confirmStep = pendingConfirm?.steps.find((s) => s.verdict.action === 'confirm');
  const confirmLabel = confirmStep ? confirmStep.line : pendingConfirm?.text || 'Confirm action';

  function handleTerminalRun(e: React.FormEvent) {
    e.preventDefault();
    const cmd = terminalInput.trim();
    if (!cmd) return;
    setTerminalInput('');
    const low = cmd.toLowerCase();
    if (low === 'clear' || low === 'cls') {
      setTerminalLines([]);
      return;
    }
    let out = `Executed "${cmd}" inside DeskPilot terminal`;
    if (low === 'node -v') out = 'v22.24.0';
    else if (low === 'whoami') out = 'deskpilot\\windows-copilot';
    else if (low === 'help') out = 'Built-in commands: node -v, dir, whoami, clear';
    else if (low === 'dir') out = 'Directory: server.ts  package.json  electron/  lib/  src/';
    setTerminalLines((prev) => [...prev.slice(-6), { cmd, out }]);
  }

  async function toggleScreenShare() {
    setScreenError(null);
    if (screenActive) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setScreenActive(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenError('Screen capture is unavailable in this browser context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      streamRef.current = stream;
      setScreenActive(true);
      setManualTab('screen');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      stream.getVideoTracks()[0].onended = () => {
        setScreenActive(false);
        streamRef.current = null;
      };
    } catch {
      setScreenError('Screen capture permission cancelled or blocked by frame policy.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="deskpilot-sky-stage relative overflow-hidden rounded-2xl border border-slate-200/80 p-5 sm:p-7 shadow-sm dark:border-slate-800 min-h-[490px] flex flex-col justify-between">
        {/* Top bar of stage: Switchable Windows targets + Screen Capture */}
        <div className="relative z-10 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-white/85 p-1 backdrop-blur-md border border-white/60 dark:bg-slate-900/85 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => {
                setWindowMinimized(false);
                setManualTab('directory');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                currentApp === 'directory'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              Directory
            </button>
            <button
              type="button"
              onClick={() => {
                setWindowMinimized(false);
                setManualTab('terminal');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                currentApp === 'terminal'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              Windows Terminal
            </button>
            <button
              type="button"
              onClick={() => {
                setWindowMinimized(false);
                setManualTab('edge');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                currentApp === 'edge'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Microsoft Edge
            </button>
            <button
              type="button"
              onClick={() => {
                setWindowMinimized(false);
                setManualTab('screen');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                currentApp === 'screen'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              Screen Stream
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs font-medium text-slate-700/90 dark:text-slate-300">
            {hasDrawAnnotation && (
              <button
                type="button"
                onClick={() => setAnnotationsCleared(true)}
                className="inline-flex items-center gap-1 rounded-md bg-white/85 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-white dark:bg-slate-900/85 dark:text-slate-200"
              >
                <Eraser className="h-3 w-3" />
                Clear ink
              </button>
            )}
            <span className="tabular-nums">
              Windows 11 Stage · {mode}
            </span>
          </div>
        </div>

        {/* Simulated Windows 11 App Window */}
        {windowMinimized ? (
          <div className="relative z-10 my-auto flex justify-center">
            <button
              type="button"
              onClick={() => setWindowMinimized(false)}
              className="rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-lg hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              Restore minimized window ({currentApp})
            </button>
          </div>
        ) : (
          <div
            className={`relative z-10 mx-auto w-full rounded-xl border border-slate-200/90 bg-white/95 shadow-xl backdrop-blur-sm dark:border-slate-700/90 dark:bg-slate-900/95 overflow-hidden transition-all ${
              windowMaximized ? 'max-w-full' : 'max-w-2xl'
            }`}
          >
            {/* Windows Titlebar with live Minimize / Maximize / Close */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/80">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <span>
                  {currentApp === 'directory'
                    ? 'Directory'
                    : currentApp === 'terminal'
                      ? 'Windows Terminal — PowerShell'
                      : currentApp === 'edge'
                        ? 'Microsoft Edge — DeskPilot Docs'
                        : 'Live Screen Capture'}
                </span>
                <span className="font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                  {currentApp === 'directory'
                    ? `${filteredPeople.length} of 248 people`
                    : currentApp === 'terminal'
                      ? 'WindowsTerminal.exe'
                      : currentApp === 'edge'
                        ? 'msedge.exe'
                        : screenActive
                          ? 'Streaming live'
                          : 'Ready'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-500">
                <button
                  type="button"
                  aria-label="Minimize window"
                  onClick={() => setWindowMinimized(true)}
                  className="rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Maximize window"
                  onClick={() => setWindowMaximized((v) => !v)}
                  className="rounded p-1 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <Square className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  aria-label="Close window via Alt+F4 safety gate"
                  onClick={() => void onRunTask('press alt+f4', mode, platform)}
                  className="rounded p-1 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Interactive Directory App */}
            {currentApp === 'directory' && (
              <div className="grid grid-cols-12 min-h-[280px]">
                <div className="col-span-4 border-r border-slate-100 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/40 hidden sm:block">
                  {[
                    { name: 'All People', count: 248, dot: true },
                    { name: 'Favorites', count: 12 },
                    { name: 'Recently Added', count: 9 },
                  ].map((g) => (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => setDirectoryGroup(g.name)}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left transition-colors ${
                        directoryGroup === g.name
                          ? 'bg-white font-semibold text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:bg-white/60 dark:text-slate-400 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {g.dot && <span className="h-2.5 w-2.5 rounded-xs bg-[#FF5A36]" />}
                        {g.name}
                      </span>
                      <span className="text-slate-400 tabular-nums">{g.count}</span>
                    </button>
                  ))}

                  <div className="px-2.5 pt-3 pb-1 text-[11px] font-medium text-slate-400">Groups</div>
                  {[
                    { name: 'Team', count: 31 },
                    { name: 'Clients', count: 86 },
                    { name: 'Partners', count: 40 },
                  ].map((g) => (
                    <button
                      key={g.name}
                      type="button"
                      onClick={() => setDirectoryGroup(g.name)}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left transition-colors ${
                        directoryGroup === g.name
                          ? 'bg-white font-semibold text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-600 hover:bg-white/60 dark:text-slate-400 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span>{g.name}</span>
                      <span className="text-slate-400 tabular-nums">{g.count}</span>
                    </button>
                  ))}
                </div>

                <div className="col-span-12 sm:col-span-8 p-3.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex flex-1 items-center gap-2 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        activeQuery
                          ? 'border-[#FF5A36]/60 bg-orange-50/40 text-slate-900 dark:bg-orange-950/20 dark:text-slate-100'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <input
                        type="text"
                        value={directorySearchInput}
                        onChange={(e) => setDirectorySearchInput(e.target.value)}
                        placeholder={typedText || 'Search people'}
                        aria-label="Filter Directory people"
                        className="w-full bg-transparent text-xs text-slate-900 placeholder-slate-400 focus:outline-none dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void onRunTask(
                          `Find ${directorySearchInput.trim() || 'Jev'} in Directory`,
                          mode,
                          platform,
                        )
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        pendingConfirm
                          ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      Search
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredPeople.slice(0, 6).map((person) => {
                      const isMatch =
                        (activeQuery && person.name.toLowerCase().includes(activeQuery.toLowerCase())) ||
                        selectedPerson?.name === person.name;
                      return (
                        <button
                          key={person.name}
                          type="button"
                          onClick={() => setSelectedPerson(selectedPerson?.name === person.name ? null : person)}
                          className={`grid w-full grid-cols-12 items-center gap-2 py-2 px-2 rounded text-left transition-colors ${
                            isMatch
                              ? 'bg-orange-50/90 dark:bg-orange-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="col-span-5 flex items-center gap-2 min-w-0">
                            <span
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white ${person.color}`}
                            >
                              {person.initials}
                            </span>
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {person.name}
                            </span>
                          </div>
                          <span className="col-span-4 truncate text-slate-500 dark:text-slate-400">
                            {person.role}
                          </span>
                          <span className="col-span-3 truncate text-right text-slate-500 dark:text-slate-400">
                            {person.company}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {selectedPerson && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {selectedPerson.name} · {selectedPerson.role}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onRunTask(`send message to ${selectedPerson.name}`, mode, platform)}
                          className="inline-flex items-center gap-1 rounded bg-[#FF5A36] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#E74A27]"
                        >
                          <Send className="h-3 w-3" />
                          Send
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRunTask(`delete contact ${selectedPerson.name}`, mode, platform)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Interactive Windows Terminal */}
            {currentApp === 'terminal' && (
              <div className="min-h-[280px] flex flex-col justify-between bg-slate-950 p-4 font-mono text-xs text-slate-200">
                <div className="space-y-2">
                  <div className="text-slate-400">Windows PowerShell — DeskPilot UIA Target (type help, node -v, dir, whoami, clear)</div>
                  {terminalLines.map((row, i) => (
                    <div key={i} className="space-y-0.5">
                      <div>
                        <span className="text-emerald-400">PS C:\Users\DeskPilot&gt;</span> {row.cmd}
                      </div>
                      <div className="text-slate-400">{row.out}</div>
                    </div>
                  ))}
                  {activeTask && (
                    <div className="space-y-0.5">
                      <div>
                        <span className="text-emerald-400">PS C:\Users\DeskPilot&gt;</span> {typedText || activeTask.text}
                      </div>
                      {activeTask.status === 'denied' ? (
                        <div className="rounded border border-rose-500/40 bg-rose-950/50 px-3 py-1.5 text-rose-300">
                          Blocked by DeskPilot safety gate: {activeTask.summary}
                        </div>
                      ) : (
                        <div className="text-orange-300">{activeTask.summary}</div>
                      )}
                    </div>
                  )}
                </div>

                <form onSubmit={handleTerminalRun} className="mt-3 flex items-center gap-2 border-t border-slate-800 pt-2">
                  <span className="text-emerald-400">PS&gt;</span>
                  <input
                    type="text"
                    value={terminalInput}
                    onChange={(e) => setTerminalInput(e.target.value)}
                    placeholder="Run interactive command..."
                    className="flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                  />
                </form>
              </div>
            )}

            {/* Interactive Microsoft Edge */}
            {currentApp === 'edge' && (
              <div className="min-h-[280px] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEdgeTab('release')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        edgeTab === 'release'
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-500'
                      }`}
                    >
                      Release Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => setEdgeTab('privacy')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        edgeTab === 'privacy'
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-slate-100'
                          : 'text-slate-500'
                      }`}
                    >
                      What leaves your computer
                    </button>
                  </div>
                  <span className="rounded bg-amber-200/80 px-2 py-0.5 font-medium text-slate-900">
                    Find: {typedText || 'Release Notes'}
                  </span>
                </div>

                {edgeTab === 'release' ? (
                  <div className="space-y-2 text-slate-600 dark:text-slate-300 leading-relaxed">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">DeskPilot 0.2.0 — Windows Co-Pilot</p>
                    <p>
                      Streams changed screen regions and voice transcripts directly to your chosen model while keeping every destructive shortcut gated in code.
                    </p>
                    <p className="rounded bg-orange-50 px-2.5 py-1.5 text-slate-800 dark:bg-orange-950/30 dark:text-orange-200">
                      Background mode operates inside the target Windows UIA tree without displacing your physical mouse pointer.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 text-slate-600 dark:text-slate-300 leading-relaxed">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Data & Telemetry Boundary</p>
                    <p>
                      No analytics or tracking telemetry leaves your device. History, macros, and per-app notes stay encrypted locally with AES-256-GCM.
                    </p>
                    <p>
                      Using Local Ollama keeps frames and audio 100% offline; cloud providers receive only active frames and transcripts when chosen.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Live Browser Screen Capture Stream */}
            {currentApp === 'screen' && (
              <div className="min-h-[280px] flex flex-col items-center justify-center bg-slate-950 p-4 text-center text-xs text-slate-300">
                {screenActive ? (
                  <div className="w-full space-y-2">
                    <video ref={videoRef} autoPlay playsInline muted className="max-h-56 w-full rounded-lg object-contain bg-black" />
                    <button
                      type="button"
                      onClick={() => void toggleScreenShare()}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Stop Screen Stream
                    </button>
                  </div>
                ) : (
                  <div className="max-w-sm space-y-3">
                    <Monitor className="mx-auto h-8 w-8 text-[#FF5A36]" />
                    <p className="text-sm font-semibold text-white">Live Screen Capture</p>
                    <p className="text-slate-400">
                      Stream a real window or display tab directly into the DeskPilot stage using browser screen capture.
                    </p>
                    {screenError && <p className="text-rose-400">{screenError}</p>}
                    <button
                      type="button"
                      onClick={() => void toggleScreenShare()}
                      className="rounded-lg bg-[#FF5A36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E74A27]"
                    >
                      Start Screen Capture
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SVG Dotted Flight Trail + Draw/Guide Annotation Layer */}
        <svg
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={`M 88 86 Q 74 58 ${buddyCoords.x} ${buddyCoords.y}`}
            fill="none"
            stroke={effectiveBuddy === 'paused' ? '#F59E0B' : '#FF5A36'}
            strokeWidth="0.45"
            strokeDasharray="1.1 1.3"
            opacity="0.7"
          />
          <circle
            cx={buddyCoords.x}
            cy={buddyCoords.y}
            r="2.4"
            fill="none"
            stroke={effectiveBuddy === 'paused' ? '#F59E0B' : '#FF5A36'}
            strokeWidth="0.35"
            opacity="0.6"
          />
          {hasDrawAnnotation && (
            <g>
              <rect
                x="39"
                y="26"
                width="26"
                height="8"
                rx="1.5"
                fill="rgba(255,90,54,0.08)"
                stroke="#FF5A36"
                strokeWidth="0.55"
              />
              <line x1="68" y1="45" x2="63" y2="34" stroke="#FF5A36" strokeWidth="0.55" />
            </g>
          )}
        </svg>

        {/* Animated DeskPilot Teardrop Buddy */}
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-all duration-500 ease-out"
          style={{ left: `${buddyCoords.x}%`, top: `${buddyCoords.y}%` }}
        >
          <DeskPilotBuddy
            state={effectiveBuddy}
            size={46}
            dashed={mode === 'dry-run' && !previewState}
          />
        </div>

        {/* Dry-run "Would run" preview card with direct "Run live now" button */}
        {mode === 'dry-run' && activeTask && !pendingConfirm && (
          <div className="absolute right-8 bottom-14 z-30 w-64 rounded-xl bg-slate-950/95 p-3.5 text-xs text-slate-100 shadow-2xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span>Would run (dry-run)</span>
              <span>No input sent</span>
            </div>
            <pre className="font-mono text-[11px] leading-relaxed text-orange-200 overflow-x-auto">
              {activeTask.steps.slice(0, 4).map((s) => s.line).join('\n')}
            </pre>
            <button
              type="button"
              onClick={() => void onRunTask(activeTask.text, 'background', platform)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#FF5A36] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E74A27]"
            >
              <Play className="h-3 w-3" />
              Run live in Background
            </button>
          </div>
        )}

        {/* Floating Confirmation Pill */}
        {pendingConfirm && (
          <div
            role="alert"
            className="absolute left-1/2 bottom-12 z-30 -translate-x-1/2 flex items-center gap-3 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 whitespace-nowrap"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-amber-500 text-[11px] font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {countdown}
            </span>
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
              {confirmLabel}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">in {countdown} s</span>
            <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onConfirmHistory(pendingConfirm.id, false)}
              className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirmHistory(pendingConfirm.id, true)}
              className="px-2 py-1 text-xs font-semibold text-[#FF5A36] hover:text-[#E24826]"
            >
              Now
            </button>
          </div>
        )}

        {/* Bottom Stage Footer */}
        <div className="relative z-10 mt-4 flex items-center justify-between text-xs">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/85 px-3 py-1.5 text-slate-800 shadow-xs backdrop-blur-sm dark:bg-slate-900/85 dark:text-slate-200">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="inline-block h-2 w-2 rounded-full bg-[#FF5A36]" aria-hidden="true" />
              {BUDDY_STATE_CARDS.find((c) => c.state === effectiveBuddy)?.badge || 'Ready'}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-slate-600 dark:text-slate-400">
              {mode === 'drive'
                ? 'Press Esc twice to stop everything'
                : mode === 'background'
                  ? 'Your pointer stays put'
                  : mode === 'dry-run'
                    ? 'Nothing is clicked'
                    : 'Highlights target elements only'}
            </span>
          </div>

          {mode === 'background' && (
            <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-500/50 bg-white/60 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
              <MousePointer2 className="h-3 w-3" />
              Your pointer
            </div>
          )}
        </div>
      </div>

      {/* 7 Buddy States Strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Buddy States
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {previewState ? (
              <button
                type="button"
                onClick={() => onSelectPreviewState(null)}
                className="font-medium text-[#FF5A36] hover:underline"
              >
                Reset to live state
              </button>
            ) : (
              'Click any state to preview on the stage'
            )}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {BUDDY_STATE_CARDS.map((card) => {
            const active = previewState === card.state || (!previewState && buddyState === card.state);
            return (
              <button
                key={card.state}
                type="button"
                onClick={() => onSelectPreviewState(previewState === card.state ? null : card.state)}
                className={`flex flex-col items-center rounded-lg border p-2.5 text-left transition-colors ${
                  active
                    ? 'border-[#FF5A36] bg-orange-50/60 dark:border-[#FF5A36] dark:bg-orange-950/20'
                    : 'border-slate-200/80 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/70 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="mb-1.5 flex h-11 items-center justify-center">
                  <DeskPilotBuddy state={card.state} size={32} />
                </div>
                <div className="w-full text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {card.label}
                </div>
                <div className="w-full text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {card.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
