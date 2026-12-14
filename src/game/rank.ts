import { CareerStats, Difficulty, RankTier } from './types';

export const RANK_TIERS: RankTier[] = [
  { name: 'Bronze', minVr: 0, color: 'text-amber-600', accentHex: '#d97706' },
  { name: 'Silver', minVr: 1000, color: 'text-slate-300', accentHex: '#cbd5e1' },
  { name: 'Gold', minVr: 1400, color: 'text-amber-400', accentHex: '#fbbf24' },
  { name: 'Platinum', minVr: 1900, color: 'text-teal-300', accentHex: '#5eead4' },
  { name: 'Diamond', minVr: 2500, color: 'text-sky-400', accentHex: '#38bdf8' },
  { name: 'Legend', minVr: 3200, color: 'text-orange-400', accentHex: '#fb923c' },
];

const STORAGE_KEY = 'vorax_arena_career_v1';

const DEFAULT_CAREER: CareerStats = {
  vr: 1000,
  matchesPlayed: 0,
  wins: 0,
  totalKills: 0,
  bestPlacement: null,
  highestKills: 0,
};

export function loadCareerStats(): CareerStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAREER };
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return {
      vr: typeof parsed.vr === 'number' ? Math.max(0, Math.round(parsed.vr)) : 1000,
      matchesPlayed: typeof parsed.matchesPlayed === 'number' ? parsed.matchesPlayed : 0,
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      bestPlacement: typeof parsed.bestPlacement === 'number' ? parsed.bestPlacement : null,
      highestKills: typeof parsed.highestKills === 'number' ? parsed.highestKills : 0,
    };
  } catch {
    return { ...DEFAULT_CAREER };
  }
}

export function saveCareerStats(stats: CareerStats): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export function getRankTier(vr: number): { current: RankTier; next: RankTier | null; progress: number } {
  let idx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (vr >= RANK_TIERS[i].minVr) idx = i;
  }
  const current = RANK_TIERS[idx];
  const next = idx < RANK_TIERS.length - 1 ? RANK_TIERS[idx + 1] : null;
  if (!next) {
    return { current, next: null, progress: 1 };
  }
  const span = next.minVr - current.minVr;
  const progress = Math.max(0, Math.min(1, (vr - current.minVr) / span));
  return { current, next, progress };
}

export function computeVrDelta(
  placement: number,
  totalCombatants: number,
  kills: number,
  damageDealt: number,
  difficulty: Difficulty
): number {
  const diffMult = difficulty === 'LEGEND' ? 1.35 : difficulty === 'VETERAN' ? 1.1 : 0.9;
  const normalizedPlacement = (totalCombatants - placement) / Math.max(1, totalCombatants - 1);
  // Top finishes gain positive placement VR; bottom finishes lose a bit
  const placementScore = normalizedPlacement * 75 - 24;
  const victoryBonus = placement === 1 ? 35 : placement <= 3 ? 12 : 0;
  const killScore = kills * 14;
  const damageScore = Math.min(25, Math.floor(damageDealt / 60));
  const rawDelta = (placementScore + victoryBonus + killScore + damageScore) * diffMult;
  return Math.round(rawDelta);
}

export function recordMatchResult(
  placement: number,
  totalCombatants: number,
  kills: number,
  damageDealt: number,
  difficulty: Difficulty
): { previousVr: number; newVr: number; vrDelta: number; career: CareerStats } {
  const current = loadCareerStats();
  const previousVr = current.vr;
  const rawDelta = computeVrDelta(placement, totalCombatants, kills, damageDealt, difficulty);
  const newVr = Math.max(0, previousVr + rawDelta);
  const vrDelta = newVr - previousVr;

  const updated: CareerStats = {
    vr: newVr,
    matchesPlayed: current.matchesPlayed + 1,
    wins: current.wins + (placement === 1 ? 1 : 0),
    totalKills: current.totalKills + kills,
    bestPlacement: current.bestPlacement === null ? placement : Math.min(current.bestPlacement, placement),
    highestKills: Math.max(current.highestKills, kills),
  };
  saveCareerStats(updated);
  return { previousVr, newVr, vrDelta, career: updated };
}
