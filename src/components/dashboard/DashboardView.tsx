import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { VaultDocument } from '../../db';
import { ActionButton } from '../ui/ActionButton';
import { EmergencyHudStrip } from './EmergencyHudStrip';
import { DailyMissionCard } from './DailyMissionCard';
import { ContextLenses } from './ContextLenses';
import { AddRecordSheet, type AddRecordChoice } from './AddRecordSheet';
import type { OnboardingItem, OnboardingStageId } from '../../utils/onboardingState';

interface DashboardViewProps {
  documents: VaultDocument[];
  onSelectDocument: (doc: VaultDocument) => void;
  /** Opens the document create form pre-filled for an onboarding checklist item. */
  onAddDocument: (stageId: OnboardingStageId, item: OnboardingItem) => void;
  /** Power-user escape hatch from the Chapter Mission Bar. */
  onBrowseAll: () => void;
  /** Opens the tailored "Cashless Health" create flow from the Emergency HUD. */
  onAddCashlessCard: () => void;
  /** Opens the type-specific creation form picked from the Add Record sheet. */
  onAddRecord: (choice: AddRecordChoice) => void;
}

/**
 * The Multi-Zone Command HUD — the vault's home screen, assembled from three
 * zones in priority order: the always-visible Emergency HUD, the paced
 * onboarding mission strip, and the Physical Context Lenses for browsing
 * everything else. Supersedes the old Expiry Radar banner (now the Radar
 * lens) and the flat "Recent Records" list (now just whatever lens you're
 * on).
 */
export const DashboardView: React.FC<DashboardViewProps> = ({
  documents,
  onSelectDocument,
  onAddDocument,
  onBrowseAll,
  onAddCashlessCard,
  onAddRecord,
}) => {
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <EmergencyHudStrip documents={documents} onAddCashlessCard={onAddCashlessCard} />

      <DailyMissionCard onAddDocument={onAddDocument} onBrowseAll={onBrowseAll} />

      <ContextLenses documents={documents} onSelectDocument={onSelectDocument} />

      <ActionButton
        variant="primary"
        className="w-full py-3 text-sm font-semibold rounded-2xl glow-cyan"
        icon={<Plus className="w-4 h-4" />}
        onClick={() => setIsSheetOpen(true)}
      >
        Add Record
      </ActionButton>

      {isSheetOpen && (
        <AddRecordSheet
          onChoose={(choice) => {
            setIsSheetOpen(false);
            onAddRecord(choice);
          }}
          onClose={() => setIsSheetOpen(false)}
        />
      )}
    </div>
  );
};
