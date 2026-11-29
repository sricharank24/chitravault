import { DocumentForm } from './DocumentForm'
import type { ComponentProps } from 'react'
import { useBackLayer } from '../../utils/backNavigation';

type DocumentFormModalProps = Pick<ComponentProps<typeof DocumentForm>, 'initialValues' | 'onSaved'> & { onClose: () => void }

/** Modal shell around the generic DocumentForm, for creating a document from inside another record's detail view. */
export function DocumentFormModal({ initialValues, onSaved, onClose }: DocumentFormModalProps) {
  useBackLayer(true, onClose)
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm px-4 py-6">
      <div className="w-full max-w-sm max-h-full overflow-y-auto bg-vault-card border border-vault shadow-2xl p-5 clip-chamfer">
        <DocumentForm initialValues={initialValues} onSaved={onSaved} onCancel={onClose} />
      </div>
    </div>
  )
}
