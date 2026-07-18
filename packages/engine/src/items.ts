import {
  DDT_MATCH_CAP,
  ITEM_DEFS,
  RARE_PER_MAGAZINE_CAP,
  SCALING,
  tierWeightsFor,
  type GameState,
  type ItemTier,
  type ItemType,
  type PlayerFull,
} from '@shellshock/shared';
import { nextFloat, pickOne } from './rng';

const BY_TIER: Record<ItemTier, ItemType[]> = { common: [], uncommon: [], rare: [] };
for (const [item, def] of Object.entries(ITEM_DEFS) as [ItemType, (typeof ITEM_DEFS)[ItemType]][]) {
  BY_TIER[def.tier].push(item);
}

/** Items that let you LEARN a shell instead of blind-guessing the chamber. */
const INFO_ITEMS: ItemType[] = ['magnifying_glass', 'phone'];

/** Rares still allowed under their caps right now. */
function availableRares(state: GameState): ItemType[] {
  return BY_TIER.rare.filter((item) => {
    if (item === 'dont_do_that') return state.ddtDealtTotal < DDT_MATCH_CAP;
    return (state.rareDealtThisMagazine[item] ?? 0) < RARE_PER_MAGAZINE_CAP;
  });
}

function drawOne(state: GameState): ItemType {
  const weights = tierWeightsFor(state.magazineNumber);
  const roll = nextFloat(state);
  let tier: ItemTier =
    roll < weights.common
      ? 'common'
      : roll < weights.common + weights.uncommon
        ? 'uncommon'
        : 'rare';

  if (tier === 'rare') {
    const rares = availableRares(state);
    if (rares.length === 0) {
      tier = 'uncommon'; // rare pool exhausted -> demote the draw
    } else {
      const item = pickOne(state, rares);
      if (item === 'dont_do_that') state.ddtDealtTotal++;
      else state.rareDealtThisMagazine[item] = (state.rareDealtThisMagazine[item] ?? 0) + 1;
      return item;
    }
  }
  return pickOne(state, BY_TIER[tier]);
}

/**
 * Draw a player's reload allotment, honoring the hand cap and the flat-shot
 * draw penalty. Returns the items actually added.
 */
export function drawItemsForPlayer(state: GameState, player: PlayerFull): ItemType[] {
  const cfg = SCALING[state.playerCount];
  let count = cfg.itemsPerReload;

  if (player.skipNextDraws > 0) {
    const penalty = Math.min(player.skipNextDraws, count);
    count -= penalty;
    player.skipNextDraws -= penalty;
  }

  const room = cfg.handCap - player.items.length;
  count = Math.min(count, Math.max(room, 0));

  const drawn: ItemType[] = [];
  let desperationUsed = false;
  for (let i = 0; i < count; i++) {
    let item = drawOne(state);
    // Desperation draw: a player hanging on their last life gets their first
    // common of the reload upgraded to an uncommon — a small comeback nudge
    // (rubber-banding) that never touches the shell odds.
    if (!desperationUsed && player.lives === 1 && ITEM_DEFS[item].tier === 'common') {
      item = pickOne(state, BY_TIER.uncommon);
      desperationUsed = true;
    }
    drawn.push(item);
  }

  // Anti-guess guarantee: every reload must leave you holding at least one
  // information item (magnifier / phone) so you always have a way to KNOW the
  // chamber instead of blind-guessing. If neither the cards you keep nor the
  // ones you just drew include one, turn the last draw into a magnifier.
  if (drawn.length > 0 && ![...player.items, ...drawn].some((it) => INFO_ITEMS.includes(it))) {
    drawn[drawn.length - 1] = 'magnifying_glass';
  }

  for (const item of drawn) player.items.push(item);
  return drawn;
}
