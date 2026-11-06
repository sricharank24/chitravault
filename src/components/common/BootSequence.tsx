import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';

const STORAGE_KEY = 'chitravault_booted';
const BOOT_DURATION_MS = 1000;
const FADE_DURATION_MS = 200;

const TELEMETRY_LINES = [
  'INITIALIZING AIR-GAPPED VAULT...',
  'DEXIE_IDB: MOUNTED & VERIFIED',
  'SYSTEM READY // ACCESS GRANTED',
];

interface BootSequenceProps {
  /** Fired once the sequence finishes (or immediately, if this session already booted). */
  onComplete: () => void;
}

function hasAlreadyBooted(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    // Private-browsing / storage-disabled: never let this block the app.
    return true;
  }
}

/**
 * A ~1.2s tactical boot overlay shown once per browser session, right before
 * the real app takes over — sets the tone without becoming a tax on every
 * reload.
 */
export function BootSequence({ onComplete }: BootSequenceProps) {
  const [skip] = useState(hasAlreadyBooted);
  const [progressStarted, setProgressStarted] = useState(false);
  const [visibleLines, setVisibleLines] = useState(0);
  const [isFadingOut, setIsFadingOut] = useState(false);

  useEffect(() => {
    if (skip) {
      onComplete();
      return;
    }

    // Flip on the next frame so the width transition actually animates
    // instead of snapping straight to 100% on the first paint.
    const raf = requestAnimationFrame(() => setProgressStarted(true));

    const timers = [
      setTimeout(() => setVisibleLines(1), 0),
      setTimeout(() => setVisibleLines(2), 400),
      setTimeout(() => setVisibleLines(3), 750),
      setTimeout(() => setIsFadingOut(true), BOOT_DURATION_MS),
      setTimeout(() => {
        try {
          sessionStorage.setItem(STORAGE_KEY, 'true');
        } catch {
          // Ignore — worst case the sequence just replays next session.
        }
        onComplete();
      }, BOOT_DURATION_MS + FADE_DURATION_MS),
    ];

    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
    };
    // Intentionally runs once per mount — this overlay is never re-triggered
    // by prop changes, only by being mounted at all.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (skip) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-vault-base transition-opacity duration-200 ${
        isFadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Hexagonal vault logo, pulsing with a cyan glow */}
      <div className="relative flex items-center justify-center w-20 h-20">
        <div className="absolute inset-0 rounded-full bg-accent-cyan/20 blur-xl animate-pulse" />
        <div className="clip-hex w-16 h-16 bg-vault-card border border-accent-cyan glow-cyan animate-pulse flex items-center justify-center">
          <Lock className="w-6 h-6 text-accent-cyan-bright" />
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5 min-h-18">
        {TELEMETRY_LINES.slice(0, visibleLines).map((line) => (
          <p key={line} className="font-mono text-[11px] tracking-wider text-accent-cyan-bright">
            {line}
          </p>
        ))}
      </div>

      <div className="w-40 h-1 rounded-full bg-vault-card border border-vault overflow-hidden">
        <div
          className={`h-full bg-accent-cyan ease-linear ${
            progressStarted ? 'w-full duration-1000' : 'w-0 duration-0'
          }`}
        />
      </div>
    </div>
  );
}
