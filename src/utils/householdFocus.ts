/** One-shot "go to this person / asset (and open this record)" request, e.g. from Vault Search. */
export interface FocusRequest {
  ownerId: string
  recordId?: string
}

export const FOCUS_EVENT = 'kosh:focus-owner'
let pending: FocusRequest | null = null

export function requestFocus(request: FocusRequest) {
  pending = request
  window.dispatchEvent(new Event(FOCUS_EVENT))
}

export function consumeFocus(): FocusRequest | null {
  const request = pending
  pending = null
  return request
}

export const hasPendingFocus = () => pending !== null
