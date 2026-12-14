import { OutfitId, OutfitSpec } from './types';

export const OUTFITS: OutfitSpec[] = [
  {
    id: 'apex_vanguard',
    name: 'Apex Vanguard',
    subtitle: 'Obsidian Ballistic Rig',
    jacket: 0x202936,
    pants: 0x181f29,
    vest: 0x11161d,
    boots: 0x0d1015,
    pouches: 0x3b3528,
    visor: 0xf59e0b,
    helmet: 0x181f29,
    skinTone: 0xd29c76,
    swatchHex: '#f59e0b',
  },
  {
    id: 'desert_mercenary',
    name: 'Desert Mercenary',
    subtitle: 'Coyote Sand Tactical',
    jacket: 0x6b5c43,
    pants: 0x4f4432,
    vest: 0x38422d,
    boots: 0x3b2f22,
    pouches: 0x7c6a4c,
    visor: 0xfbbf24,
    helmet: 0x5c503a,
    skinTone: 0xc58c65,
    swatchHex: '#ca8a04',
  },
  {
    id: 'crimson_raider',
    name: 'Crimson Raider',
    subtitle: 'Assault Spec-Ops',
    jacket: 0x2b181b,
    pants: 0x18181b,
    vest: 0x4c1419,
    boots: 0x111113,
    pouches: 0x27272a,
    visor: 0xef4444,
    helmet: 0x221618,
    skinTone: 0xd6a17c,
    swatchHex: '#ef4444',
  },
  {
    id: 'arctic_ghost',
    name: 'Arctic Ghost',
    subtitle: 'Alpine Recon Suit',
    jacket: 0x9aa6b5,
    pants: 0x64748b,
    vest: 0x334155,
    boots: 0x1e293b,
    pouches: 0x475569,
    visor: 0x38bdf8,
    helmet: 0xb8c3d1,
    skinTone: 0xddb090,
    swatchHex: '#38bdf8',
  },
  {
    id: 'jungle_commando',
    name: 'Jungle Commando',
    subtitle: 'Woodland Recon Gear',
    jacket: 0x2f432b,
    pants: 0x233020,
    vest: 0x1c2219,
    boots: 0x241d15,
    pouches: 0x444b34,
    visor: 0x10b981,
    helmet: 0x273824,
    skinTone: 0xb9825c,
    swatchHex: '#10b981',
  },
];

const OUTFIT_KEY = 'vorax_selected_outfit_v1';

export function getOutfitById(id: OutfitId): OutfitSpec {
  return OUTFITS.find((o) => o.id === id) || OUTFITS[0];
}

export function loadSelectedOutfit(): OutfitId {
  try {
    const saved = localStorage.getItem(OUTFIT_KEY) as OutfitId | null;
    if (saved && OUTFITS.some((o) => o.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'apex_vanguard';
}

export function saveSelectedOutfit(id: OutfitId): void {
  try {
    localStorage.setItem(OUTFIT_KEY, id);
  } catch {
    // ignore
  }
}
