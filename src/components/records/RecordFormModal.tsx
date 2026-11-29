import { RecordForm } from './RecordForm'
import type { RecordKind } from '../../utils/recordSchemas'
import { useBackLayer } from '../../utils/backNavigation';

interface RecordFormModalProps {
  kind: RecordKind
  initialValues?: Record<string, string>
  onSaved: (id: number) => void
  onClose: () => void
}

/** Modal shell around RecordForm for flows that aren't inside the Vault (e.g. the onboarding checklist). */
export function RecordFormModal({ kind, initialValues, onSaved, onClose }: RecordFormModalProps) {
  useBackLayer(true, onClose)
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm px-4 py-6">
      <div className="w-full max-w-sm max-h-full overflow-y-auto bg-vault-card border border-vault shadow-2xl p-5 clip-chamfer">
        <RecordForm kind={kind} initialValues={initialValues} onSaved={onSaved} onCancel={onClose} />
      </div>
    </div>
  )
}
