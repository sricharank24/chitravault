import React, { useState } from 'react';
import { CheckCircle2, Circle, ScanLine, UserPlus, PartyPopper, Moon, ChevronRight, Sparkles } from 'lucide-react';
import { ActionButton } from '../ui/ActionButton';
import { QuickAddContactModal } from '../onboarding/QuickAddContactModal';
import { EmergencyHealthModal } from '../health/EmergencyHealthModal';
import { RecordFormModal } from '../records/RecordFormModal';
import { PhysicalAssetModal } from '../safe/PhysicalAssetModal';
import {
  useOnboardingState,
  getCurrentStage,
  getNextStage,
  getStageNumber,
  getStageProgress,
  isItemComplete,
  completeItem,
  advanceStage,
  pauseSetup,
  resumeSetup,
  unlockAll,
  type OnboardingItem,
  type OnboardingStageId,
} from '../../utils/onboardingState';

interface DailyMissionCardProps {
  /** Opens the document create form pre-filled for this checklist item. */
  onAddDocument: (stageId: OnboardingStageId, item: OnboardingItem) => void;
  /** Called when a power user chooses to skip the guided flow entirely. */
  onBrowseAll?: () => void;
}

export const DailyMissionCard: React.FC<DailyMissionCardProps> = ({ onAddDocument, onBrowseAll }) => {
  const state = useOnboardingState();
  const [contactItem, setContactItem] = useState<OnboardingItem | null>(null);
  // Covers every non-contact, non-generic checklist item: each opens its own
  // dedicated dossier modal instead of the generic DocumentForm.
  const [dossierItem, setDossierItem] = useState<OnboardingItem | null>(null);

  if (state.status !== 'in_progress') return null;

  const stage = getCurrentStage(state);
  if (!stage) return null;

  const { completed, total } = getStageProgress(state, stage);
  const allDone = completed === total;
  const nextStage = getNextStage(state);

  const handleSkipAhead = () => {
    unlockAll();
    onBrowseAll?.();
  };

  if (allDone && state.paused) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-vault-card border border-accent-mint/30 px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-accent-mint shrink-0" />
          <p className="text-xs font-medium text-accent-mint truncate">
            Chapter {getStageNumber(stage)} secured. Pick up whenever you're ready.
          </p>
        </div>
        <button
          onClick={resumeSetup}
          className="text-xs font-semibold text-accent-mint hover:underline shrink-0"
        >
          Resume Setup
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4 rounded-2xl bg-vault-card border border-vault p-4">
        {allDone ? (
          <div className="flex flex-col items-center text-center gap-3 py-2">
            <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-vault-card border border-accent-mint/40 glow-mint">
              <PartyPopper className="w-6 h-6 text-accent-mint" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-gray-100">
                Great progress! Chapter {getStageNumber(stage)} is secured.
              </p>
              <p className="text-xs text-gray-400 max-w-xs">
                {nextStage
                  ? `Have a couple more minutes to add ${nextStage.title}, or would you like to pause here?`
                  : "You've built the full 5-chapter foundation of your vault."}
              </p>
            </div>
            <div className="flex gap-2 w-full pt-1">
              <ActionButton
                variant="primary"
                size="sm"
                className="flex-1"
                icon={nextStage ? <ChevronRight className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                onClick={advanceStage}
              >
                {nextStage ? 'Continue to Next Step →' : 'Finish Setup'}
              </ActionButton>
              {nextStage && (
                <ActionButton
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  icon={<Moon className="w-4 h-4" />}
                  onClick={pauseSetup}
                >
                  Pause for Now
                </ActionButton>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-xs font-bold tracking-wider uppercase text-accent-cyan-bright">
                  Chapter {getStageNumber(stage)}
                </span>
                <h3 className="text-sm font-bold text-gray-100 mt-0.5">{stage.title}</h3>
                <p className="text-xs text-gray-400 mt-0.5">{stage.subtitle}</p>
              </div>
            </div>

            <ul className="space-y-1 -mx-1">
              {stage.items.map((item) => {
                const done = isItemComplete(state, stage.id, item.id);
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-1 py-1.5 rounded-xl"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-accent-mint shrink-0" />
                      ) : (
                        <Circle className="w-4 h-4 text-gray-600 shrink-0" />
                      )}
                      <span
                        className={`text-sm truncate ${
                          done ? 'text-gray-500 line-through' : 'text-gray-200'
                        }`}
                      >
                        {item.label}
                      </span>
                    </div>
                    {!done && (
                      <ActionButton
                        size="sm"
                        variant="secondary"
                        className="shrink-0"
                        icon={
                          item.type === 'document' ? (
                            <ScanLine className="w-3.5 h-3.5" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )
                        }
                        onClick={() => {
                          if (item.type === 'contact') return setContactItem(item);
                          if (item.formVariant && item.formVariant !== 'health-insurance') {
                            return setDossierItem(item);
                          }
                          return onAddDocument(stage.id, item);
                        }}
                      >
                        {item.type === 'document' ? 'Add / Scan' : 'Add'}
                      </ActionButton>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-gray-400">
                <span className="font-medium">
                  {completed} of {total} completed
                </span>
                <button
                  onClick={advanceStage}
                  className="font-semibold text-accent-cyan-bright hover:underline"
                >
                  Continue anyway
                </button>
              </div>
              <div className="h-1.5 rounded-full bg-vault-base border border-vault overflow-hidden">
                <div
                  className="h-full rounded-full bg-accent-cyan transition-all"
                  style={{ width: `${total === 0 ? 0 : (completed / total) * 100}%` }}
                />
              </div>
            </div>

            <div className="text-center pt-0.5">
              <button
                onClick={handleSkipAhead}
                className="text-xs font-medium text-gray-500 hover:text-gray-300 hover:underline"
              >
                Skip ahead / Browse all categories
              </button>
            </div>
          </>
        )}
      </div>

      {contactItem && (
        <QuickAddContactModal
          title={contactItem.label}
          suggestedName={contactItem.suggestedTitle}
          onSaved={() => {
            completeItem(stage.id, contactItem.id);
            setContactItem(null);
          }}
          onClose={() => setContactItem(null)}
        />
      )}

      {dossierItem?.formVariant === 'health-profile' && (
        <EmergencyHealthModal
          onSaved={() => {
            completeItem(stage.id, dossierItem.id);
            setDossierItem(null);
          }}
          onClose={() => setDossierItem(null)}
        />
      )}

      {dossierItem?.formVariant === 'vehicle-rc' && (
        <RecordFormModal
          kind="vehicle_rc"
          onSaved={() => {
            completeItem(stage.id, dossierItem.id);
            setDossierItem(null);
          }}
          onClose={() => setDossierItem(null)}
        />
      )}

      {dossierItem?.formVariant === 'continuity-dossier' && (
        <RecordFormModal
          kind={dossierItem.insuranceKind === 'life' ? 'term_insurance' : 'bank_account'}
          onSaved={() => {
            completeItem(stage.id, dossierItem.id);
            setDossierItem(null);
          }}
          onClose={() => setDossierItem(null)}
        />
      )}

      {dossierItem?.formVariant === 'physical-asset' && (
        <PhysicalAssetModal
          onSaved={() => {
            completeItem(stage.id, dossierItem.id);
            setDossierItem(null);
          }}
          onClose={() => setDossierItem(null)}
        />
      )}
    </>
  );
};
