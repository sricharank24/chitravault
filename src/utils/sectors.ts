import type { VaultFilterId } from './vaultFilters'

export interface SectorStyle {
  label: string
  icon: string
  /** Selected-tab classes: the sector's signature phosphor colour with glow. */
  active: string
  /** Solid accent used for card strips and corner notches. */
  strip: string
  /** Matching text colour for headings on that sector's cards. */
  text: string
  /** Telemetry-strip readout while the sector is selected. */
  telemetry: string
}

export const SECTORS: Record<VaultFilterId, SectorStyle> = {
  person: {
    label: 'IDENTITY',
    icon: '👤',
    active: 'border-emerald-500 text-emerald-400 bg-emerald-950/30 shadow-[0_0_12px_rgba(16,185,129,0.2)]',
    strip: 'bg-emerald-500',
    text: 'text-emerald-400',
    telemetry: 'SECTOR // IDENTITY ▸ BIOMETRICS // LICENCES // PASSES',
  },
  vehicles: {
    label: 'WHEELS',
    icon: '🏎️',
    active: 'border-amber-500 text-amber-400 bg-amber-950/30 shadow-[0_0_12px_rgba(245,158,11,0.2)]',
    strip: 'bg-amber-500',
    text: 'text-amber-400',
    telemetry: 'SECTOR // WHEELS ▸ FLEET // PUCS // RSA HOTLINES',
  },
  home: {
    label: 'PROPERTY',
    icon: '🏛️',
    active: 'border-cyan-500 text-cyan-400 bg-cyan-950/30 shadow-[0_0_12px_rgba(6,182,212,0.2)]',
    strip: 'bg-cyan-500',
    text: 'text-cyan-400',
    telemetry: 'SECTOR // PROPERTY ▸ DEEDS // KHATA // APPLIANCES',
  },
  finance: {
    label: 'TREASURY',
    icon: '🛡️',
    active: 'border-violet-500 text-violet-400 bg-violet-950/30 shadow-[0_0_12px_rgba(139,92,246,0.2)]',
    strip: 'bg-violet-500',
    text: 'text-violet-400',
    telemetry: 'SECTOR // TREASURY ▸ LIQUIDITY // RETIREMENT // POLICIES',
  },
  safes: {
    label: 'BUNKERS',
    icon: '🔐',
    active: 'border-rose-500 text-rose-400 bg-rose-950/30 shadow-[0_0_12px_rgba(244,63,94,0.2)]',
    strip: 'bg-rose-500',
    text: 'text-rose-400',
    telemetry: 'SECTOR // BUNKERS ▸ SAFE LOCKS // MASTER KEYS // VAULTS',
  },
}

/** Records that fit no sector (should be rare) get a neutral strip. */
export const NEUTRAL_SECTOR = { strip: 'bg-zinc-600', text: 'text-zinc-400' }
