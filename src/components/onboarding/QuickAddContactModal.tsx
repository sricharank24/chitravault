import React, { useState } from 'react';
import type { FormEvent } from 'react';
import { X } from 'lucide-react';
import { db } from '../../db';
import { ActionButton } from '../ui/ActionButton';
import { useBackLayer } from '../../utils/backNavigation';

interface QuickAddContactModalProps {
  title: string;
  suggestedName?: string;
  onSaved: () => void;
  onClose: () => void;
}

const inputClass =
  'rounded-none clip-chamfer-sm bg-[color:var(--bg-surface)] border border-vault px-3 py-2 text-sm text-gray-100 placeholder-gray-500 focus:border-[color:var(--accent-gold)] focus:outline-none focus:ring-1 focus:ring-[color:var(--accent-gold)]';
const labelClass = 'text-xs font-medium text-gray-400';

/**
 * A deliberately tiny contact form used by the onboarding checklist for
 * "lifeline contact" style items — the full contacts UI doesn't exist yet,
 * but a name + relationship + phone is enough to unblock an early win.
 */
export const QuickAddContactModal: React.FC<QuickAddContactModalProps> = ({
  title,
  suggestedName,
  onSaved,
  onClose,
}) => {
  useBackLayer(true, onClose);
  const [name, setName] = useState(suggestedName ?? '');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setError('Name and phone number are required.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      await db.contacts.add({
        name: name.trim(),
        relationship: relationship.trim(),
        phone: phone.trim(),
        email: '',
        notes: '',
        createdAt: now,
        updatedAt: now,
      });
      onSaved();
    } catch {
      setError('Something went wrong while saving. Please try again.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm px-4">
      <div className="w-full max-w-sm rounded-3xl bg-vault-card border border-vault shadow-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-100">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-vault-base transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {error && (
            <p className="rounded-lg bg-accent-crimson/10 border border-accent-crimson/30 px-3 py-2 text-xs text-accent-crimson" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="contact-name" className={labelClass}>
              Name
            </label>
            <input
              id="contact-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="e.g. Mom, Dr. Sharma"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="contact-relationship" className={labelClass}>
              Relationship
            </label>
            <input
              id="contact-relationship"
              type="text"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className={inputClass}
              placeholder="e.g. Spouse, Sibling, Doctor"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="contact-phone" className={labelClass}>
              Phone Number
            </label>
            <input
              id="contact-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
              placeholder="e.g. +91 98765 43210"
            />
          </div>

          <div className="mt-1 flex gap-2">
            <ActionButton type="submit" disabled={isSaving} className="flex-1 clip-chamfer rounded-none" size="sm">
              {isSaving ? 'Saving…' : 'Save Contact'}
            </ActionButton>
            <ActionButton type="button" variant="secondary" onClick={onClose} disabled={isSaving} className="flex-1" size="sm">
              Cancel
            </ActionButton>
          </div>
        </form>
      </div>
    </div>
  );
};
