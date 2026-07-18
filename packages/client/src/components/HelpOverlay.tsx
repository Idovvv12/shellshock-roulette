/**
 * In-game rules reference, opened from the "?" button on the table.
 * Exists mostly so nobody has to ask "what do grudge tokens do?" mid-match.
 */
export function HelpOverlay({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="panel stack help-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="How to play"
      >
        <div className="row spread">
          <h3>How to play</h3>
          <button className="small ghost" onClick={onClose}>
            close
          </button>
        </div>

        <div>
          <p className="eyebrow">The gun</p>
          <p className="dim">
            Shoot yourself or anyone else. <strong>Self + blank</strong> → you go again.{' '}
            <strong>Self + live</strong> → you lose a life, gun moves on.{' '}
            <strong>Other + blank</strong> → the gun passes to them.{' '}
            <strong>Other + live</strong> → they lose a life, gun moves to the next seat.
          </p>
        </div>

        <div>
          <p className="eyebrow">The shells</p>
          <p className="dim">
            Every magazine is revealed <strong>once</strong> when it loads — how many live, how many
            blank — then hidden. Nothing on screen tracks them for you.{' '}
            <strong>Count them in your head.</strong>
          </p>
        </div>

        <div>
          <p className="eyebrow">Grudge tokens ⚑</p>
          <p className="dim">
            When someone shoots at you, a <strong>grudge</strong> is marked. If your very next shot
            is straight back at them, it's a <strong>flat shot</strong>: no "go again" on a blank, and
            you draw one less card next round. But if you do <em>anything else first</em> — shoot
            someone else, shoot yourself, play the long game — the grudge converts into a{' '}
            <strong>grudge token</strong>.
          </p>
          <p className="dim">
            Bank <strong>4 tokens</strong> and spend them on your turn for <strong>any card you
            want</strong>, straight into your hand. Tokens can also be traded. Revenge is legal —
            patience just pays better.
          </p>
        </div>

        <div>
          <p className="eyebrow">Cards</p>
          <p className="dim">
            You draw <strong>3 cards</strong> at the start of every round and can hold up to{' '}
            <strong>6</strong>. Every hand is face-up — tap any card, yours or a rival's, to read
            what it does. Playing a card opens a short window where anyone holding{' '}
            <strong>Don't Do That</strong> can cancel it. Shots can never be canceled.
          </p>
        </div>

        <div>
          <p className="eyebrow">Trading</p>
          <p className="dim">
            Once per turn you may propose a trade — cards and grudge tokens both count as currency.
            Deals, bribes, and betrayals are all fair play.
          </p>
        </div>
      </div>
    </div>
  );
}
