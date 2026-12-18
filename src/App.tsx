import React, { useEffect, useState } from 'react';
import type { VaultDocument } from './db';
import { AppHeader } from './components/layout/AppHeader';
import { BottomNav, type TabType } from './components/layout/BottomNav';
import { DashboardView } from './components/dashboard/DashboardView';
import { VaultView } from './views/VaultView';
import { viewForAddChoice, type VaultViewState } from './views/vaultViewState';
import type { AddRecordChoice } from './components/dashboard/AddRecordSheet';
import { LockScreen } from './components/LockScreen';
import { ReloadPrompt } from './components/ReloadPrompt';
import { useAuthSession } from './utils/useAuthSession';
import { WelcomeModal } from './components/onboarding/WelcomeModal';
import { BiometricOffer } from './components/onboarding/BiometricOffer';
import { hasBiometricCredential, isBiometricsAvailable } from './utils/auth';
import { PAIRING_COMPLETE_EVENT } from './utils/pairingFlow';
import { VaultSearchSheet } from './components/household/VaultSearchSheet';
import { FOCUS_EVENT } from './utils/householdFocus';
import { WhoIsUsingPrompt } from './components/onboarding/WhoIsUsingPrompt';
import { db } from './db';
import { getActiveSpaceId, LOCAL_SPACE, setActiveSpaceId } from './utils/vaultSpace';
import { IntentFork } from './components/onboarding/IntentFork';
import { LinkModal } from './components/settings/SharePairPanel';
import { isPinConfigured } from './utils/auth';
import { markIntentDone, useIntentDone, useWelcomeTourVisible } from './utils/welcomeTour';
import { NAVIGATE_HOUSEHOLD_EVENT } from './utils/pairingFlow';
import { startAutoSync } from './utils/autoSync';
import './utils/changeTracking';
import { BootSequence } from './components/common/BootSequence';
import { RadarView } from './views/RadarView';
import { SettingsView } from './views/SettingsView';
import { migrateLegacyDocumentsIfNeeded } from './utils/householdMigration';
import { EmergencyView } from './views/EmergencyView';
import { HouseholdView } from './views/HouseholdView';
import { installBackNavigation, useBackLayer } from './utils/backNavigation';
import { useLegacyDocuments, useLensAccess } from './utils/personaLens';
import { ContinuityView } from './views/ContinuityView';
import {
  completeItem,
  type OnboardingItem,
  type OnboardingStageId,
} from './utils/onboardingState';

export const App: React.FC = () => {
  const [isBooting, setIsBooting] = useState(true);

  // Copy legacy documents into the household model (a no-op once it has run; legacy rows are never touched).
  useEffect(() => {
    migrateLegacyDocumentsIfNeeded().catch((error) => console.error('[KOSH] Household migration failed', error));
  }, []);

  const auth = useAuthSession();
  const { lens, canExport, isLocalSpace } = useLensAccess();
  // The legacy document vault is this device's own, unflagged data: never shown in a paired vault or to Trusted.
  const legacyAllowed = isLocalSpace && lens !== 'trusted';
  const [setupSkipped, setSetupSkipped] = useState(false);
  const isLocked = !auth.isAuthenticated && !(setupSkipped && !auth.hasPin);

  // Anyone who already had a PIN before the intent screen existed is not a first-launch user.
  useEffect(() => {
    if (isPinConfigured()) markIntentDone();
  }, []);
  const intentDone = useIntentDone();
  const welcomeVisible = useWelcomeTourVisible();
  const [linkOpen, setLinkOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Offer Face / fingerprint unlock once per device after a PIN unlock or a new pairing; "Not now" is remembered.
  const [bioOffer, setBioOffer] = useState(false);
  useEffect(() => {
    const maybeOffer = async (force: boolean) => {
      if (hasBiometricCredential() || !isPinConfigured() || !(await isBiometricsAvailable())) return;
      let declined = false;
      try {
        declined = localStorage.getItem('kosh_biometric_offer_declined') === '1';
      } catch {
        // Storage unavailable: offer anyway.
      }
      if (force || !declined) setBioOffer(true);
    };
    const onPaired = () => void maybeOffer(true);
    window.addEventListener(PAIRING_COMPLETE_EVENT, onPaired);
    // Delay a little so it does not collide with the intent / welcome screens.
    const timer = isLocked ? undefined : setTimeout(() => void maybeOffer(false), 2500);
    return () => {
      window.removeEventListener(PAIRING_COMPLETE_EVENT, onPaired);
      clearTimeout(timer);
    };
  }, [isLocked]);

  // A Co-Owner's device with nothing of its own opens on the vault it was invited to, on its member profile.
  useEffect(() => {
    if (isLocked || getActiveSpaceId() !== LOCAL_SPACE) return;
    let live = true;
    void (async () => {
      const [own, vaults] = await Promise.all([
        db.household_records.filter((r) => !r.sourceVaultId && !r.isSample).count(),
        db.paired_vaults.filter((v) => v.role === 'co_owner').toArray(),
      ]);
      const target = vaults.find((v) => v.linkedMemberId) ?? vaults[0];
      if (live && own === 0 && target && getActiveSpaceId() === LOCAL_SPACE) setActiveSpaceId(target.vaultId);
    })();
    return () => {
      live = false;
    };
  }, [isLocked]);

  // On vault unlock: ask the browser not to evict our storage, and keep paired vaults in sync in the background.
  useEffect(() => {
    if (isLocked) return;
    void navigator.storage?.persist?.();
    return startAutoSync();
  }, [isLocked]);
  const [activeTab, setActiveTab] = useState<TabType>('vault');
  const [showSettings, setShowSettings] = useState(false);
  // After pairing, land on the (populated) Household screen.
  useEffect(() => {
    const go = () => {
      setShowSettings(false);
      setLegacyOpen(false);
      setActiveTab('vault');
    };
    window.addEventListener(NAVIGATE_HOUSEHOLD_EVENT, go);
    // A search result jumps to Household; the view picks the request up when it mounts.
    window.addEventListener(FOCUS_EVENT, go);
    return () => {
      window.removeEventListener(NAVIGATE_HOUSEHOLD_EVENT, go);
      window.removeEventListener(FOCUS_EVENT, go);
    };
  }, []);
  // Trusted has no Schedule tab; if the lens switches while it is open, land on Household (Vault).
  if (lens === 'trusted' && activeTab === 'schedule') setActiveTab('vault');
  /** The Household tab shows the household model; this opens the older flat document vault instead. */
  const [legacyOpen, setLegacyOpen] = useState(false);
  useEffect(() => installBackNavigation(), []);
  // Back, topmost first: overlays register their own layers later, so they close before these.
  useBackLayer(activeTab !== 'vault', () => setActiveTab('vault'));
  useBackLayer(legacyOpen && legacyAllowed, () => setLegacyOpen(false));
  useBackLayer(showSettings, () => setShowSettings(false));
  const [viewMode, setViewMode] = useState<'dashboard' | 'all-docs'>('dashboard');
  const [docsView, setDocsView] = useState<VaultViewState>({ mode: 'list' });
  const [pendingOnboardingItem, setPendingOnboardingItem] = useState<{
    stageId: OnboardingStageId;
    itemId: string;
  } | null>(null);

  const documents = useLegacyDocuments() ?? [];

  const openDocument = (doc: VaultDocument) => {
    setDocsView({ mode: 'detail', id: doc.id });
    setViewMode('all-docs');
  };

  const openAllDocs = () => {
    setDocsView({ mode: 'list' });
    setViewMode('all-docs');
  };

  const openAddRecord = (choice: AddRecordChoice) => {
    setPendingOnboardingItem(null);
    setDocsView(viewForAddChoice(choice));
    setViewMode('all-docs');
  };

  const openOnboardingDocument = (stageId: OnboardingStageId, item: OnboardingItem) => {
    setPendingOnboardingItem({ stageId, itemId: item.id });
    if (item.formVariant === 'health-insurance') setDocsView({ mode: 'create-record', kind: 'health_insurance' });
    else if (item.insuranceKind === 'motor') setDocsView({ mode: 'create-record', kind: 'motor_insurance' });
    else setDocsView({ mode: 'create', initialValues: { title: item.suggestedTitle, category: item.category } });
    setViewMode('all-docs');
  };

  const openCashlessCardForm = () => {
    setDocsView({ mode: 'create-record', kind: 'health_insurance' });
    setViewMode('all-docs');
  };

  /** The Vault's single "← Back": returns to the Dashboard from the list, or from a screen the Dashboard deep-linked into. */
  const exitDocumentsView = () => {
    setPendingOnboardingItem(null);
    setDocsView({ mode: 'list' });
    setViewMode('dashboard');
  };

  /** Jumps from a Radar document row straight to that document's detail sheet in the Ledger tab. */
  const openDocumentFromRadar = (doc: VaultDocument) => {
    setActiveTab('vault');
    setLegacyOpen(true);
    openDocument(doc);
  };

  return (
    <div className="min-h-screen bg-canvas text-[color:var(--text-primary)] font-sans pb-24 print:bg-white print:pb-0">
      {isLocked && (
        <LockScreen
          hasPin={auth.hasPin}
          onUnlocked={auth.unlock}
          onSetupComplete={auth.completeSetup}
          onSkipSetup={() => setSetupSkipped(true)}
        />
      )}

      <ReloadPrompt />

      {isBooting && <BootSequence onComplete={() => setIsBooting(false)} />}

      {!isLocked && !intentDone && !linkOpen && (
        <IntentFork
          onOwn={markIntentDone}
          onLink={() => {
            markIntentDone();
            setLinkOpen(true);
          }}
        />
      )}
      {!isLocked && intentDone && !linkOpen && welcomeVisible && <WelcomeModal />}
      {!isLocked && searchOpen && <VaultSearchSheet onClose={() => setSearchOpen(false)} />}
      {!isLocked && intentDone && <WhoIsUsingPrompt />}
      {!isLocked && bioOffer && (
        <BiometricOffer
          onDone={(enrolled) => {
            if (!enrolled) {
              try {
                localStorage.setItem('kosh_biometric_offer_declined', '1');
              } catch {
                // ignore
              }
            }
            setBioOffer(false);
          }}
        />
      )}
      {!isLocked && linkOpen && <LinkModal onClose={() => setLinkOpen(false)} />}

      {/* Mobile-First Container */}
      <div
        inert={isLocked}
        className="w-full max-w-md sm:max-w-lg mx-auto min-h-screen flex flex-col overflow-x-hidden shadow-2xl print:min-h-0 print:bg-white print:shadow-none"
      >
        <AppHeader onLockClick={auth.lock} onSettingsClick={() => setShowSettings(true)} onSearchClick={() => setSearchOpen(true)} />

        <main className="flex-1 px-4 pb-5 pt-6 space-y-6 print:p-0">
          {showSettings && <SettingsView onBack={() => setShowSettings(false)} />}

          {!showSettings && activeTab === 'vault' && (!legacyOpen || !legacyAllowed) && <HouseholdView />}

          {!showSettings && activeTab === 'vault' && legacyOpen && legacyAllowed && (
            <>
              <button
                type="button"
                onClick={() => setLegacyOpen(false)}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg p-2.5 text-sm font-medium text-gray-400 hover:text-gray-200 active:bg-zinc-800 touch-manipulation"
              >
                ← Household
              </button>
              {viewMode === 'dashboard' ? (
                <DashboardView
                  documents={documents}
                  onSelectDocument={openDocument}
                  onAddDocument={openOnboardingDocument}
                  onBrowseAll={openAllDocs}
                  onAddCashlessCard={openCashlessCardForm}
                  onAddRecord={openAddRecord}
                />
              ) : (
                <VaultView
                  initialView={docsView}
                  onCreated={() => {
                    if (!pendingOnboardingItem) return;
                    completeItem(pendingOnboardingItem.stageId, pendingOnboardingItem.itemId);
                    setPendingOnboardingItem(null);
                  }}
                  onExit={exitDocumentsView}
                />
              )}
            </>
          )}

          {!showSettings && activeTab === 'schedule' && <RadarView onOpenDocument={openDocumentFromRadar} />}

          {!showSettings && activeTab === 'emergency' && (
            <div className="space-y-6">
              <EmergencyView />
              {/* Cold-storage recovery sheets export the whole vault, private records included. */}
              {canExport && <ContinuityView />}
            </div>
          )}
        </main>

        <BottomNav
          activeTab={activeTab}
          onTabChange={(tab) => {
            setShowSettings(false);
            setActiveTab(tab);
          }}
        />
      </div>
    </div>
  );
};

export default App;
