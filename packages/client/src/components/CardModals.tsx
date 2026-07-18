import { ITEM_DEFS, ITEM_TYPES, type ItemType } from '@shellshock/shared';
import { ITEM_ICONS } from './icons';

/**
 * Tap-a-card detail: shows exactly what a card does — works for your own
 * hand and for any face-up card on another player's plaque. If the card is
 * yours and playable right now, a Play button doubles as the play action.
 */
export function CardInfoModal({
  item,
  ownerName,
  canPlay,
  onPlay,
  onClose,
}: {
  item: ItemType;
  ownerName: string | null;
  canPlay: boolean;
  onPlay: () => void;
  onClose: () => void;
}): JSX.Element {
  const def = ITEM_DEFS[item];
  const Icon = ITEM_ICONS[item];
  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel stack card-info" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={def.name}>
        <div className="card-info-hero item-card" data-tier={def.tier}>
          <span className="item-card-tier" />
          <Icon className="item-card-icon" />
          <span className="item-card-name">{def.name}</span>
        </div>
        <div>
          <p className="eyebrow">{def.tier}{ownerName ? ` · ${ownerName}` : ''}</p>
          <p>{def.description}</p>
          {item === 'dont_do_that' && (
            <p className="ddt-explainer">
              ⚡ Reaction card — you can never play this on your own turn. The moment another player plays a
              card, a short window pops up: slam <b>"Don't do that"</b> in time and their card is destroyed.
            </p>
          )}
        </div>
        <div className="row">
          {canPlay && (
            <button className="primary" onClick={onPlay}>
              Play it
            </button>
          )}
          <button className="ghost" onClick={onClose}>
            {canPlay ? 'not now' : 'close'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Grudge-token cash-in: pick ANY card. Rendered only when you can afford it.
 */
export function RedeemModal({
  onPick,
  onClose,
}: {
  onPick: (item: ItemType) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel stack" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Redeem grudge tokens">
        <div className="row spread">
          <h3>Spend 4 grudge tokens</h3>
          <button className="small ghost" onClick={onClose}>
            cancel
          </button>
        </div>
        <p className="dim">Choose any card — it goes straight into your hand.</p>
        <div className="redeem-grid">
          {ITEM_TYPES.map((item) => {
            const def = ITEM_DEFS[item];
            const Icon = ITEM_ICONS[item];
            return (
              <button
                key={item}
                className="item-card"
                data-tier={def.tier}
                title={def.description}
                onClick={() => onPick(item)}
              >
                <span className="item-card-tier" />
                <Icon className="item-card-icon" />
                <span className="item-card-name">{def.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
