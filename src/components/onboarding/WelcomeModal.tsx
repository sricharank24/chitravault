import React, { useState } from 'react';
import { ShieldCheck, Lock, Sparkles, ArrowRight } from 'lucide-react';
import { ActionButton } from '../ui/ActionButton';
import { markWelcomeSeen } from '../../utils/onboardingState';

interface Screen {
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  body: string;
}

const SCREENS: Screen[] = [
  {
    icon: <ShieldCheck className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />,
    eyebrow: 'Welcome',
    title: 'Welcome to KOSH',
    body: "Your family's private, emergency-ready vault — every document and contact that matters, in one calm place.",
  },
  {
    icon: <Lock className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />,
    eyebrow: 'Your data, your device',
    title: '100% On-Device & Zero Cloud',
    body: 'Everything is encrypted locally in your browser. No internet server can read your data — not even us.',
  },
  {
    icon: <Sparkles className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />,
    eyebrow: 'Getting started',
    title: "We'll build this together",
    body: "One step at a time — starting with a 60-second win today. No need to add everything at once.",
  },
];

export const WelcomeModal: React.FC = () => {
  const [step, setStep] = useState(0);
  const isLast = step === SCREENS.length - 1;
  const screen = SCREENS[step];

  const finish = () => markWelcomeSeen();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm px-4">
      <div className="w-full max-w-sm sm:max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 flex flex-col gap-6">
        <div className="flex justify-end">
          <button
            onClick={finish}
            className="text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition"
          >
            Skip intro
          </button>
        </div>

        <div className="flex flex-col items-center text-center gap-4 px-2">
          <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50">
            {screen.icon}
          </div>
          <div className="space-y-1.5">
            <span className="text-xs font-bold tracking-wider uppercase text-indigo-600 dark:text-indigo-400">
              {screen.eyebrow}
            </span>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{screen.title}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{screen.body}</p>
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5">
          {SCREENS.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === step ? 'w-5 bg-indigo-600' : 'w-1.5 bg-slate-200 dark:bg-slate-700'
              }`}
            />
          ))}
        </div>

        {isLast ? (
          <ActionButton
            variant="primary"
            className="w-full py-3 text-sm font-semibold rounded-2xl"
            icon={<Sparkles className="w-4 h-4" />}
            onClick={finish}
          >
            Start Chapter 1
          </ActionButton>
        ) : (
          <ActionButton
            variant="primary"
            className="w-full py-3 text-sm font-semibold rounded-2xl"
            icon={<ArrowRight className="w-4 h-4" />}
            onClick={() => setStep((s) => s + 1)}
          >
            Next
          </ActionButton>
        )}
      </div>
    </div>
  );
};
