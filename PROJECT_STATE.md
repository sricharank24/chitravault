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
- **E1 (3-Tier Visibility & Trusted View Lens):** see "Visibility Architecture" below.

## Next Planned Tracks
- **E2–E5:** Multi-device WebCrypto E2EE sync, QR pairing, and Cloudflare Worker relay (no automated third-party dead-man switches). **Sync must exclude every record whose `visibility === 'private'`** (filter before serialising/encrypting, not on the receiving side). `household` and `trusted` records may sync.

## Visibility Architecture (Track E1)
- **Field:** `HouseholdRecord.visibility?: 'household' | 'trusted' | 'private'` (`src/types/household.ts`). `undefined` means `household`, so existing Dexie rows need no migration and the schema/indexes are unchanged. The drawer stores `household` as no value.
  - `household`: shared family essentials (default). `trusted`: sensitive financial/legal records for a spouse or trusted person. `private`: device-only, hidden from Trusted View, never synced.
- **Lens:** `src/utils/personaLens.ts` persists `'owner' | 'trusted'` in `localStorage` (`kosh_persona_lens`, default `owner`). Exports `usePersonaLens`, `useHouseholdRecords()` (lens-filtered live query), `filterForLens`, `isVisibleInLens`, `visibilityOf`.
- **Rule:** read household records through `useHouseholdRecords()` (or `filterForLens`), never `db.household_records.toArray()` directly in UI code, so `private` records are dropped before any list, count, readiness score, radar timeline or emergency card is built. Consumers today: `HouseholdView`, `RadarView`, `EmergencyView`, `LockScreen` crisis sheet, `AppHeader` record count, `TrustedSummaryCard`.
- **Trusted View behaviour:** header `Owner | Trusted View` pill (beside the privacy eye); top banner "Trusted View Active — Private records hidden"; `TrustedSummaryCard` (floater health policy + TPA helpline, term life + helpline, emergency contacts; money masked via `privacyMode`); record deletion, member deletion, and backup/export are disabled or hidden (a backup would contain private records).
- **UI:** `RecordDrawer` edit mode has a 3-pill Visibility selector; the read view badges `Trusted` / `Private · device only`.
- **Legacy `db.documents`:** these rows have no visibility field, so Trusted View suppresses them entirely via `useLegacyDocuments()` (`personaLens.ts`): the lock-screen crisis sheet, Emergency tab, Schedule/Radar expiries, the legacy vault (`DashboardView`/`VaultView` fall back to `HouseholdView`), the header record count, and `ContinuityView` (its recovery sheets export the whole vault). Read legacy documents through that hook, not `db.documents.toArray()`.
- **Known gaps:** `vaultBackup` is a whole-vault owner export and still includes `private` records by design (hidden in Trusted View). A migrated household record still shows its original document's photos via `legacyDocumentId`, governed by that record's own visibility.
