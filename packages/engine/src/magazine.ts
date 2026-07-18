import {
  ENDGAME_LIVE_BIAS,
  MAX_SHELL_GAP,
  MIN_EACH_SHELL,
  SCALING,
  type GameState,
  type ShellType,
} from '@shellshock/shared';
import { nextInt, pickWeighted, shuffleInPlace } from './rng';

export interface MagazineSpec {
  shells: ShellType[];
  live: number;
  blank: number;
}

/**
 * Generate a magazine: total from the player-count range, live/blank split
 * constrained to |live - blank| <= 2 with at least 2 of each, split choice
 * weighted toward a 50% live ratio (nudged up once <=2 players remain).
 */
export function generateMagazine(state: GameState): MagazineSpec {
  const cfg = SCALING[state.playerCount];
  const total = cfg.shellsMin + nextInt(state, cfg.shellsMax - cfg.shellsMin + 1);

  const aliveCount = state.players.filter((p) => !p.eliminated).length;
  const targetLiveRatio = 0.5 + (aliveCount <= 2 ? ENDGAME_LIVE_BIAS : 0);

  const splits: { live: number; blank: number }[] = [];
  for (let live = MIN_EACH_SHELL; live <= total - MIN_EACH_SHELL; live++) {
    const blank = total - live;
    if (Math.abs(live - blank) <= MAX_SHELL_GAP) {
      splits.push({ live, blank });
    }
  }
  if (splits.length === 0) {
    // Unreachable with current SCALING (min total is 6), kept as a guard.
    throw new Error(`no valid live/blank split for total=${total}`);
  }

  const weights = splits.map((s) => 1 / (0.02 + Math.abs(s.live / total - targetLiveRatio)));
  const split = pickWeighted(state, splits, weights);

  const shells: ShellType[] = [
    ...Array<ShellType>(split.live).fill('live'),
    ...Array<ShellType>(split.blank).fill('blank'),
  ];
  shuffleInPlace(state, shells);

  return { shells, live: split.live, blank: split.blank };
}
