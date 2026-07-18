import { ITEM_DEFS, type ItemType } from '@shellshock/shared';
import { ITEM_ICONS } from './icons';

export function ItemCard({
  item,
  index,
  disabled,
  onClick,
}: {
  item: ItemType;
  index: number;
  disabled: boolean;
  onClick: () => void;
}): JSX.Element {
  const def = ITEM_DEFS[item];
  const Icon = ITEM_ICONS[item];
  return (
    <button
      className={`item-card${disabled ? ' disabled' : ''}`}
      data-hand-card
      data-card-item={item}
      data-card-index={index}
      data-tier={def.tier}
      disabled={disabled}
      title={def.description}
      onClick={onClick}
    >
      <span className="item-card-tier" />
      <Icon className="item-card-icon" />
      <span className="item-card-name">{def.name}</span>
      {item === 'dont_do_that' && <span className="item-card-reaction">Reaction</span>}
      {/* face-down side, revealed by the deal animation's 3D flip */}
      <span className="item-card-back" aria-hidden />
    </button>
  );
}
