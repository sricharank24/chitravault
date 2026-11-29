# Kosh (Chitravault) — Project State & Architecture

## Deployment & Git Workflow
- **Repo:** https://github.com/sricharank24/chitravault.git (`main` branch)
- **Live URL:** https://kosh-5iw.pages.dev (Cloudflare Pages project: `kosh`, Direct Upload via Wrangler)
- **Deploy Command:** `git push origin main && npm run build && npx wrangler pages deploy dist --project-name=kosh`

## Core Architecture
- **Stack:** Offline-first PWA (React, TypeScript, Vite, Dexie IndexedDB, Tesseract.js WASM OCR).
- **Security:** Zero-knowledge local-first storage using WebCrypto / localStorage PIN hash+salt (`auth.ts`). Master passphrases never leave the client.
- **Privacy Toggle:** Persisted state (`privacyMode.ts`) masking financial figures across cards and detail views.

## Completed Tracks
- **Core Vault & Drawers:** Read-first detail sheet, explicit edit mode, family floater insurance with TPA details, Aadhaar/PAN local OCR with Verhoeff validation.
- **A4 (Privacy Mask):** Header eye toggle masking monetary amounts (`••••••`).
- **B8 (Demat Card):** `subType: 'demat'` under `investments` (`householdConfig.ts`) with 16-digit BO ID and 1-tap copy.
- **B10 (Voter ID Cleanup):** Stripped expiry date and nominee fields; displays EPIC No., Elector Name, Constituency, Part/Serial.
- **C3 (Vehicle RC OCR):** Client-side canvas compression (`1600px` WebP) + grayscale/contrast enhancement before Tesseract OCR, regex extraction for Reg No., 17-char VIN, fuel type, validity, and raw text fallback drawer.
- **D4 (PIN Change):** Settings flow updating local PIN hash/salt without altering Dexie records.
- **E1 (Private / Trusted flags & Owner / Co-Owner / Trusted lenses):** see "Visibility Architecture" below.
- **E2 (WebCrypto Envelope Module):** `src/utils/cryptoEnvelope.ts` (native `crypto.subtle`, no dependencies); see "Sync Envelope (Track E2)" below. Not yet wired to any UI or transport.

## Next Planned Tracks
- **E3–E5:** QR pairing UI (consumes `generatePairingBundle` / `importPairingBundle`), the sync transport, and the Cloudflare Worker relay. Multi-device WebCrypto E2EE sync, QR pairing, and Cloudflare Worker relay (no automated third-party dead-man switches). **Sync must exclude every record where `isPrivate` is true (or legacy `visibility === 'private'`)** (filter before serialising/encrypting, not on the receiving side). Non-private records may sync.

## Visibility Architecture (Track E1)
- **Fields:** `HouseholdRecord.isPrivate?: boolean` and `shareWithTrusted?: boolean` (`src/types/household.ts`); both absent = off, so existing Dexie rows need no migration and indexes are unchanged. The first-build `visibility?: 'household' | 'trusted' | 'private'` is deprecated but still read: `isPrivateRecord` / `isSharedWithTrusted` (`personaLens.ts`) let an explicit flag win and otherwise fall back to the legacy tier. The drawer writes only the flags (stored when on) and clears `visibility`. `Private` on forces `shareWithTrusted` off.
- **Lenses** (`src/utils/personaLens.ts`, `localStorage` key `kosh_persona_lens`, default `owner`): `owner` sees everything; `coowner` sees `!isPrivate`, full read/write incl. Radar, no owner-wide export/restore; `trusted` sees only `!isPrivate && shareWithTrusted`, strictly read-only. Exports `usePersonaLens`, `useLensAccess()` (`canWrite` = not trusted, `canExport` = owner only), `useHouseholdRecords()`, `useLegacyDocuments()`, `filterForLens`, `isVisibleInLens`, `LENS_OPTIONS`.
- **Rule:** read household records through `useHouseholdRecords()` (or `filterForLens`), never `db.household_records.toArray()` in UI code; read legacy documents through `useLegacyDocuments()`. Consumers: `HouseholdView`, `RadarView`, `EmergencyView`, `LockScreen` crisis sheet, `AppHeader` count.
- **Compact mobile UI (360px safe):** the header is two rows: row 1 `KOSH` + `AIR-GAPPED` on the left and the eye / settings / lock icons on the right; row 2 is a full-width, equal-column `Owner | Co-Owner | Trusted` pill (`whitespace-nowrap`, `py-1 text-xs`). Record edit form has two side-by-side switches labelled just `Private` and `Trusted` (Trusted is disabled and off while Private is on); read mode shows a one-word `Private` or `Trusted` badge only when set. Lenses apply **silently**: there is no banner announcing hidden or read-only records. All long explanations live in **Settings → Access & Sharing Guide** (collapsible).
- **Trusted is read-only:** no Add/Edit/Delete (records, members, assets), no record Edit button, no gap-resolve add flow, no Radar cadence add/edit/complete (cadences have no flags, so they are hidden), no legacy `db.documents` (vault, crisis sheet, Emergency, Radar expiries, header count), no Settings PIN change, backup/restore, or `ContinuityView`.
- **Co-Owner:** record delete allowed; member/asset deletion, backup/restore and `ContinuityView` (whole-vault exports) stay Owner-only. Legacy documents are visible to Co-Owner (they have no private flag).
- **Sync (E2–E5):** exclude every record where `isPrivateRecord(r)` is true (including legacy `visibility === 'private'`), filtered before serialising/encrypting. Co-Owner device sync carries `!isPrivate` records; the Trusted lens is a local view filter only.
- **Known gaps:** `vaultBackup` is an owner-only whole-vault export and includes private records by design. A migrated household record still shows its original document's photos via `legacyDocumentId`, governed by that record's own flags.

## Sync Envelope (Track E2)
- **Module:** `src/utils/cryptoEnvelope.ts`; the private/trusted predicates live in the pure `src/utils/recordFlags.ts` (re-exported by `personaLens.ts`) so the UI lenses and the sync filter share one rule.
- **Pairing:** `generatePairingBundle(role)` makes a fresh random AES-256-GCM key per paired device (`extractable: true` only long enough to export it into the payload; the returned `cryptoKey` is a non-extractable re-import). `pairingPayload` = `KOSH1.` + base64url(JSON `{ v: 1, vaultId, role, key }`), role is `'co_owner' | 'trusted_viewer'`. `importPairingBundle(payload)` validates and returns `{ vaultId, role, cryptoKey }` with `extractable: false`. `vaultId` is a random UUID from `getOrCreateVaultId()` (`localStorage` `kosh_vault_id`), not a secret.
- **Build:** `buildEncryptedEnvelope(role, key, source)` takes a `SyncSource { vaultId, members, assets, records }` only. It has no input for `db.documents`, recovery secrets or the PIN, and `selectForRole` drops every record where `isPrivateRecord` is true (flag or legacy `visibility === 'private'`) BEFORE serialising. `co_owner`: all non-private records + all members and assets. `trusted_viewer`: only `!isPrivate && shareWithTrusted` records + `{id, name, role}` / `{id, name, type}` refs for members and assets they reference (owners and floater `covered_members`). Records are stripped of `attachments`, `attachmentId`, `legacyDocumentId`, `visibility` and `isPrivate`; a legacy `visibility: 'trusted'` is normalised to `shareWithTrusted: true`. Attachment blobs do NOT sync in E2 (a later track must decide how, and apply the same role filter).
- **Wire format:** `{ version: 1, role, iv, ciphertext, timestamp }`, base64 for `iv` (fresh 96-bit random per envelope) and `ciphertext`. `version|role|timestamp` are bound as GCM additional data, so editing them breaks decryption.
- **Open:** `openEncryptedEnvelope(envelope, key)` decrypts, validates schema/structure, and rejects (as `EnvelopeError`) wrong keys, tampering, a private record, or a non-trusted record inside a `trusted_viewer` payload. `verifyEnvelopeRoundTrip()` runs both roles plus the failure paths on synthetic data (14 checks, all passing).
- **Not in E2:** Dexie loading, merge/conflict handling by `updatedAt`, key storage on the paired device, QR rendering (E3), transport/relay (E4-E5). A Trusted Viewer's key cannot open Co-Owner envelopes because each pairing has an independent key.

## Lens UI refinements (post-E2)
- **No banners:** the "Co-Owner View — Private hidden" / "Trusted View — read-only" bars are gone. The only place the roles are explained is Settings → **Access & Sharing Guide**.
- **No summary card:** `TrustedSummaryCard` was deleted. The Trusted lens shows its `!isPrivate && shareWithTrusted` records through the normal Household list (and the Emergency tab's card, which is built from the same lens-filtered records), so nothing is duplicated at the top.
- **No readiness in Trusted:** `showReadiness = canWrite` (false only for `trusted`). In Trusted the Household Readiness card, member/asset score badges, per-entity shield score bar, "urgent" gap cards and their resolve buttons, per-section gap markers, the "NOT DOCUMENTED" blood-group line, "[ NOTHING FILED HERE YET ]" placeholders (empty sections are omitted; sections with records open by default), the `Nominee: missing` badge, and the Emergency tab's "N fields not recorded yet" nudge are all hidden. Owner and Co-Owner keep every one of them. New props: `showScore` on `MemberAvatarStrip` / `AssetStrip`; `ShieldAccordion` reads `useLensAccess()` itself.
- **Trusted hides empty people/assets:** in `HouseholdView`, the Trusted lens lists only members with at least one visible record (`recordsForMember`: records they own plus policies covering them, e.g. a family floater) and only assets that own a visible record. Owner and Co-Owner always list everyone. If no member qualifies but an asset does, the first asset is selected; if nothing qualifies the page says "Nothing has been shared with you."
- **Trusted navigation:** `BottomNav` drops the **Schedule** tab in the Trusted lens, leaving Household (tab id `vault`) and Emergency; Owner and Co-Owner keep all three. If Schedule is the active tab when the lens becomes Trusted, `App.tsx` redirects to `vault` (state adjusted during render, not in an effect), so switching back to Owner/Co-Owner stays on Household rather than jumping to Schedule. The nav is the bottom bar only; there is no top nav.

