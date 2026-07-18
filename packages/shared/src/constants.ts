import type { ItemTier, ItemType } from './types';

/** Per-player-count scaling knobs (see design doc §1). */
export interface PlayerScaling {
  lives: number;
  shellsMin: number;
  shellsMax: number;
  handCap: number;
  itemsPerReload: number;
}

export const SCALING: Record<2 | 3 | 4 | 5, PlayerScaling> = {
  2: { lives: 4, shellsMin: 6, shellsMax: 8, handCap: 8, itemsPerReload: 4 },
  3: { lives: 4, shellsMin: 7, shellsMax: 9, handCap: 8, itemsPerReload: 4 },
  4: { lives: 3, shellsMin: 9, shellsMax: 11, handCap: 8, itemsPerReload: 4 },
  5: { lives: 3, shellsMin: 10, shellsMax: 13, handCap: 8, itemsPerReload: 4 },
};

/**
 * Grudge tokens are deliberately grindy: banking this many lets you redeem
 * them for any single card of your choice (bypassing rarity caps). Revenge
 * gives one token; four restrained turns buy a guaranteed pick.
 */
export const GRUDGE_CARD_COST = 4;

/** Magazine composition: |live - blank| <= MAX_SHELL_GAP, at least MIN_EACH of each. */
export const MAX_SHELL_GAP = 2;
export const MIN_EACH_SHELL = 2;
/** Once <=2 players remain, bias the live ratio upward by this much on reloads. */
export const ENDGAME_LIVE_BIAS = 0.1;

export const ITEM_TYPES = [
  'magnifying_glass',
  'bandage',
  'ejector',
  'handcuffs',
  'saw',
  'steal',
  'phone',
  'shell_swap',
  'double_barrel',
  'dont_do_that',
] as const;

export interface ItemDef {
  tier: ItemTier;
  name: string;
  description: string;
}

export const ITEM_DEFS: Record<ItemType, ItemDef> = {
  magnifying_glass: {
    tier: 'common',
    name: 'Magnifying Glass',
    description: 'Peek at the shell currently in the chamber.',
  },
  bandage: {
    tier: 'common',
    name: 'Bandage',
    description: 'Heal 1 life (up to your maximum).',
  },
  ejector: {
    tier: 'common',
    name: 'Ejector',
    description: 'Rack the chambered shell out without firing. Everyone sees what it was.',
  },
  handcuffs: {
    tier: 'uncommon',
    name: 'Handcuffs',
    description: 'A player of your choice skips their next turn. Cannot cuff the same player twice in a row.',
  },
  saw: {
    tier: 'uncommon',
    name: 'Saw',
    description: 'Your next shot deals 2 damage if the shell is live.',
  },
  steal: {
    tier: 'uncommon',
    name: 'Steal',
    description: 'Take one random item from another player.',
  },
  phone: {
    tier: 'uncommon',
    name: 'Phone',
    description: 'A voice reveals one random shell further down the magazine — never the chambered one.',
  },
  shell_swap: {
    tier: 'rare',
    name: 'Shell Swap',
    description: 'Flip the chambered shell: live becomes blank, blank becomes live.',
  },
  double_barrel: {
    tier: 'rare',
    name: 'Double Barrel',
    description: 'Fire the chambered shell at TWO players at once (you may be one of them). This is your shot.',
  },
  dont_do_that: {
    tier: 'rare',
    name: "Don't Do That",
    description: "Play instantly when anyone plays a card: cancel it completely. Can't stop a trigger pull.",
  },
};

/** Tier draw weights (must sum to 1). Base table — used for magazine 2. */
export const TIER_WEIGHTS: Record<ItemTier, number> = {
  common: 0.55,
  uncommon: 0.3,
  rare: 0.15,
};

/**
 * Escalating stakes: item quality ramps up magazine by magazine, so early
 * rounds stay readable and late rounds feel like a finale (the pacing trick
 * behind battle-royale loot tiers and roguelike floor scaling).
 */
export function tierWeightsFor(magazineNumber: number): Record<ItemTier, number> {
  if (magazineNumber <= 1) return { common: 0.6, uncommon: 0.3, rare: 0.1 };
  if (magazineNumber === 2) return TIER_WEIGHTS;
  return { common: 0.45, uncommon: 0.35, rare: 0.2 };
}

/** Max copies of each rare dealt per magazine (Shell Swap / Double Barrel). */
export const RARE_PER_MAGAZINE_CAP = 1;
/** Max "Don't Do That" copies dealt across the whole match. */
export const DDT_MATCH_CAP = 2;

/** Server-enforced timers (ms). */
export const TURN_TIMEOUT_MS = 30_000;
export const REACTION_WINDOW_MS = 7_000;
export const DISCONNECT_GRACE_MS = 60_000;
export const TRADE_RESPONSE_TIMEOUT_MS = 15_000;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
