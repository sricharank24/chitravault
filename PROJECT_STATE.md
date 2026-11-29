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

## Next Planned Tracks
- **E1:** Spouse Persona Lens switcher and filtered household view.
- **E2–E5:** Multi-device WebCrypto E2EE sync, QR pairing, and Cloudflare Worker relay (no automated third-party dead-man switches).
