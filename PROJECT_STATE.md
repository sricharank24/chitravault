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

## Next Planned Tracks
- **E2–E5:** Multi-device WebCrypto E2EE sync, QR pairing, and Cloudflare Worker relay (no automated third-party dead-man switches). **Sync must exclude every record where `isPrivate` is true (or legacy `visibility === 'private'`)** (filter before serialising/encrypting, not on the receiving side). Non-private records may sync.

## Visibility Architecture (Track E1)
- **Fields:** `HouseholdRecord.isPrivate?: boolean` and `shareWithTrusted?: boolean` (`src/types/household.ts`); both absent = off, so existing Dexie rows need no migration and indexes are unchanged. The first-build `visibility?: 'household' | 'trusted' | 'private'` is deprecated but still read: `isPrivateRecord` / `isSharedWithTrusted` (`personaLens.ts`) let an explicit flag win and otherwise fall back to the legacy tier. The drawer writes only the flags (stored when on) and clears `visibility`. `Private` on forces `shareWithTrusted` off.
- **Lenses** (`src/utils/personaLens.ts`, `localStorage` key `kosh_persona_lens`, default `owner`): `owner` sees everything; `coowner` sees `!isPrivate`, full read/write incl. Radar, no owner-wide export/restore; `trusted` sees only `!isPrivate && shareWithTrusted`, strictly read-only. Exports `usePersonaLens`, `useLensAccess()` (`canWrite` = not trusted, `canExport` = owner only), `useHouseholdRecords()`, `useLegacyDocuments()`, `filterForLens`, `isVisibleInLens`, `LENS_OPTIONS`.
- **Rule:** read household records through `useHouseholdRecords()` (or `filterForLens`), never `db.household_records.toArray()` in UI code; read legacy documents through `useLegacyDocuments()`. Consumers: `HouseholdView`, `RadarView`, `EmergencyView`, `LockScreen` crisis sheet, `AppHeader` count, `TrustedSummaryCard`.
- **Compact mobile UI (360px safe):** header pill is `Owner | Co-Owner | Trusted` (no wrapping, `whitespace-nowrap`, tightened icon padding) beside the privacy eye. Record edit form has two side-by-side switches labelled just `Private` and `Trusted` (Trusted is disabled and off while Private is on); read mode shows a one-word `Private` or `Trusted` badge only when set. Banner: "Co-Owner View — Private hidden" / "Trusted View — read-only". All long explanations live in **Settings → Access & Sharing Guide** (collapsible).
- **Trusted is read-only:** no Add/Edit/Delete (records, members, assets), no record Edit button, no gap-resolve add flow, no Radar cadence add/edit/complete (cadences have no flags, so they are hidden), no legacy `db.documents` (vault, crisis sheet, Emergency, Radar expiries, header count), no Settings PIN change, backup/restore, or `ContinuityView`. Trusted also gets `TrustedSummaryCard` (floater + TPA helpline, term life + helpline, contacts; money follows `privacyMode`).
- **Co-Owner:** record delete allowed; member/asset deletion, backup/restore and `ContinuityView` (whole-vault exports) stay Owner-only. Legacy documents are visible to Co-Owner (they have no private flag).
- **Sync (E2–E5):** exclude every record where `isPrivateRecord(r)` is true (including legacy `visibility === 'private'`), filtered before serialising/encrypting. Co-Owner device sync carries `!isPrivate` records; the Trusted lens is a local view filter only.
- **Known gaps:** `vaultBackup` is an owner-only whole-vault export and includes private records by design. A migrated household record still shows its original document's photos via `legacyDocumentId`, governed by that record's own flags.
