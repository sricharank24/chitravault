import React, { useState } from 'react';
import { ArrowLeft, Building2, Car, FileText, IdCard, Landmark, ShieldCheck, Tv, X } from 'lucide-react';
import { useBackLayer } from '../../utils/backNavigation';

export type AddRecordChoice =
  | 'vehicle'
  | 'driving_licence'
  | 'identity'
  | 'general'
  | 'health'
  | 'life'
  | 'motor'
  | 'bank'
  | 'epf'
  | 'appliance'
  | 'member';

interface AddRecordSheetProps {
  onChoose: (choice: AddRecordChoice) => void;
  onClose: () => void;
}

const OPTION_CLASS =
  'flex w-full items-center gap-3 rounded border border-zinc-800 bg-zinc-900/60 px-3 py-3 text-left font-mono text-xs uppercase tracking-wider text-zinc-200 transition-colors hover:border-amber-500/60 hover:text-amber-400';

/** Tactical bottom sheet behind the Dashboard's "Add Record" button: one tap straight into a type-specific creation form. */
export const AddRecordSheet: React.FC<AddRecordSheetProps> = ({ onChoose, onClose }) => {
  useBackLayer(true, onClose);
  const [step, setStep] = useState<'root' | 'insurance' | 'identity'>('root');

  const rootOptions: { choice: AddRecordChoice | 'insurance' | 'identity-menu'; label: string; icon: React.ReactNode }[] = [
    { choice: 'vehicle', label: 'Vehicle (RC)', icon: <Car className="h-4 w-4" /> },
    { choice: 'insurance', label: 'Insurance Policy', icon: <ShieldCheck className="h-4 w-4" /> },
    { choice: 'bank', label: 'Bank Account', icon: <Landmark className="h-4 w-4" /> },
    { choice: 'epf', label: 'EPF / VPF', icon: <Building2 className="h-4 w-4" /> },
    { choice: 'appliance', label: 'Home Appliance', icon: <Tv className="h-4 w-4" /> },
    { choice: 'identity-menu', label: 'Identity', icon: <IdCard className="h-4 w-4" /> },
    { choice: 'general', label: 'General Document / PDF', icon: <FileText className="h-4 w-4" /> },
  ];
  const identityOptions: { choice: AddRecordChoice; label: string }[] = [
    { choice: 'member', label: 'Family Member' },
    { choice: 'driving_licence', label: 'Driving Licence' },
    { choice: 'identity', label: 'Identity Document' },
  ];
  const insuranceOptions: { choice: AddRecordChoice; label: string }[] = [
    { choice: 'health', label: 'Health Insurance' },
    { choice: 'life', label: 'Term Life Insurance' },
    { choice: 'motor', label: 'Motor Insurance' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add record"
    >
      <div
        className="mx-auto w-full max-w-md max-h-[85vh] overflow-y-auto overflow-x-hidden border-t border-zinc-800 bg-zinc-950 p-4 pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          {step !== 'root' ? (
            <button
              type="button"
              onClick={() => setStep('root')}
              className="flex min-h-11 items-center gap-1 rounded-lg p-2.5 font-mono text-[11px] uppercase tracking-wider text-zinc-400 hover:text-zinc-200 active:bg-zinc-800 touch-manipulation"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
          ) : (
            <span className="font-mono text-[11px] uppercase tracking-widest text-amber-400">Add Record</span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 active:bg-zinc-800 touch-manipulation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {step === 'root'
            ? rootOptions.map((option) => (
                <button
                  key={option.choice}
                  type="button"
                  className={OPTION_CLASS}
                  onClick={() =>
                    option.choice === 'insurance' || option.choice === 'identity-menu'
                      ? setStep(option.choice === 'insurance' ? 'insurance' : 'identity')
                      : onChoose(option.choice)
                  }
                >
                  {option.icon}
                  <span>[ {option.label} ]</span>
                </button>
              ))
            : (step === 'identity' ? identityOptions : insuranceOptions).map((option) => (
                <button key={option.choice} type="button" className={OPTION_CLASS} onClick={() => onChoose(option.choice)}>
                  {step === 'identity' ? <IdCard className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                  <span>[ {option.label} ]</span>
                </button>
              ))}
        </div>
      </div>
    </div>
  );
};
