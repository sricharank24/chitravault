/**
 * A small, locally embedded wordlist for a BIP-39-*style* (not BIP-39
 * compliant — no checksum, no official list) custodian passphrase. Kept
 * entirely local so generating a recovery passkey never needs a network
 * round-trip.
 */
const WORDLIST = [
  'amber', 'anchor', 'arrow', 'ash', 'aspen', 'atlas', 'badge', 'basalt', 'beacon', 'birch',
  'bishop', 'blade', 'bolt', 'bramble', 'brass', 'brick', 'bridge', 'brook', 'cabin', 'cairn',
  'canyon', 'cedar', 'chalk', 'channel', 'chisel', 'cinder', 'cliff', 'clover', 'coal', 'coast',
  'cobalt', 'compass', 'copper', 'coral', 'crane', 'crater', 'creek', 'crescent', 'crest', 'crow',
  'crystal', 'delta', 'desert', 'drift', 'eagle', 'ember', 'falcon', 'fern', 'flint', 'forge',
  'fossil', 'fox', 'frost', 'garnet', 'gate', 'glacier', 'granite', 'grove', 'gully', 'hammer',
  'harbor', 'hawk', 'hazel', 'hearth', 'hollow', 'hornet', 'hudson', 'hull', 'inlet', 'ivory',
  'jade', 'juniper', 'kestrel', 'ladder', 'lagoon', 'lantern', 'ledge', 'linen', 'lodge', 'lotus',
  'lumber', 'lynx', 'maple', 'marble', 'marsh', 'meadow', 'mesa', 'mill', 'mint', 'moss',
  'nest', 'nickel', 'oak', 'obsidian', 'onyx', 'orbit', 'osprey', 'otter', 'paddle', 'palisade',
  'panther', 'pebble', 'pelican', 'pepper', 'pine', 'pinnacle', 'pivot', 'plank', 'plateau', 'quarry',
  'quartz', 'raven', 'reef', 'ridge', 'rivet', 'robin', 'rook', 'rust', 'saddle', 'sage',
  'sail', 'shale', 'shield', 'shore', 'silo', 'slate', 'sliver', 'sparrow', 'spire', 'spruce',
  'steel', 'summit', 'swift', 'talon', 'tern', 'thicket', 'thistle', 'timber', 'torch', 'trail',
  'trestle', 'tundra', 'tunnel', 'turret', 'valley', 'vault', 'violet', 'walnut', 'warden', 'willow',
  'wren', 'zinc',
] as const

/** Cryptographically-random N-word passphrase, e.g. "amber-shield-orbit-timber-falcon-gate". */
export function generateMnemonic(wordCount = 6): string {
  const indices = crypto.getRandomValues(new Uint32Array(wordCount))
  return Array.from(indices, (value) => WORDLIST[value % WORDLIST.length]).join('-')
}
