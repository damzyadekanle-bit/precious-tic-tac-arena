import { useState } from 'react';
import type { BlackjackTable, Card, PokerTable, PublicPlayer, TableAction } from '../types/game';

const suits: Record<Card['suit'], string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };
const faces: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const chips = [10, 25, 50, 100, 500, 1_000];
const chipColors = [
  'bg-cyan-800',
  'bg-emerald-700',
  'bg-blue-700',
  'bg-red-800',
  'bg-violet-800',
  'bg-zinc-800',
];
const buttonStyle =
  'rounded-xl bg-emerald-200 px-4 py-2 font-bold text-emerald-950 hover:bg-white disabled:opacity-40';
const format = (value: number) => value.toLocaleString('en-US');

function Hand({ label, cards }: { label: string; cards: Array<Card | null> }) {
  return (
    <div>
      <h3 className="mb-2 break-words text-sm font-medium text-emerald-100">{label}</h3>
      <div className="flex flex-wrap gap-1.5">
        {cards.map((card, index) => (
          <span
            key={index}
            role="img"
            aria-label={
              card ? `${faces[card.rank] ?? card.rank} of ${card.suit}` : 'Face-down card'
            }
            className={`grid h-12 w-8 place-content-center rounded-md border text-center text-xs font-black leading-tight sm:h-16 sm:w-10 ${
              !card
                ? 'border-emerald-200/40 bg-emerald-900 text-emerald-300'
                : card.suit === 'hearts' || card.suit === 'diamonds'
                  ? 'border-white bg-white text-red-700'
                  : 'border-white bg-white text-zinc-950'
            }`}
          >
            {card ? (
              <>
                <span>{faces[card.rank] ?? card.rank}</span>
                <span>{suits[card.suit]}</span>
              </>
            ) : (
              '◆'
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

function Wager({
  min,
  max,
  even,
  verb,
  onSubmit,
}: {
  min: number;
  max: number;
  even?: boolean;
  verb: string;
  onSubmit: (amount: number) => void;
}) {
  const [amount, setAmount] = useState(0);
  const valid =
    Number.isSafeInteger(amount) && amount >= min && amount <= max && (!even || amount % 2 === 0);
  return (
    <div className="mt-4 rounded-xl border border-emerald-500/30 bg-black/20 p-3">
      <p className="mb-2 text-sm text-emerald-100">
        {verb} · {format(min)}–{format(max)} chips{even ? ' · even amounts' : ''}
      </p>
      <div className="flex flex-wrap gap-2" aria-label="Chip denominations">
        {chips.map((chip, index) => (
          <button
            key={chip}
            type="button"
            aria-label={`Add ${format(chip)} chips`}
            disabled={amount + chip > max}
            onClick={() => setAmount(amount + chip)}
            className={`h-12 w-12 rounded-full border-2 border-dashed border-white/70 text-xs font-bold text-white hover:brightness-125 disabled:opacity-35 ${chipColors[index]}`}
          >
            {format(chip)}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="mr-auto flex items-center gap-2 text-sm">
          <input
            type="number"
            aria-label="Wager amount"
            min={min}
            max={max}
            step={even ? 2 : 1}
            value={amount || ''}
            placeholder="0"
            onChange={(event) => setAmount(Number(event.target.value))}
            className="w-24 rounded-lg border border-white/25 bg-black/30 px-2 py-1 font-bold"
          />
          chips
        </label>
        <button
          type="button"
          className="rounded-lg border border-white/25 px-2 py-1 text-sm"
          onClick={() => setAmount(0)}
        >
          Clear
        </button>
        <button
          type="button"
          className="rounded-lg border border-white/25 px-2 py-1 text-sm"
          onClick={() => setAmount(min)}
        >
          Min
        </button>
        <button
          type="button"
          className="rounded-lg border border-white/25 px-2 py-1 text-sm"
          onClick={() => setAmount(max)}
        >
          Max
        </button>
        <button
          type="button"
          disabled={!valid}
          className={buttonStyle}
          onClick={() => onSubmit(amount)}
        >
          {verb}
          {amount ? ` ${format(amount)}` : ''}
        </button>
      </div>
    </div>
  );
}

export function CardTable({
  game,
  players,
  me,
  active,
  connected,
  onAction,
  onNext,
}: {
  game: BlackjackTable | PokerTable;
  players: PublicPlayer[];
  me?: PublicPlayer;
  active: boolean;
  connected: boolean;
  onAction: (move: TableAction, amount?: number) => void;
  onNext: () => void;
}) {
  const seat = me?.seat ?? 0;
  const opponent = players.find((player) => player.seat !== seat);
  const available = active && connected && Boolean(me && opponent?.connected);
  const playable = available && game.turn === seat;
  const finished = game.winner !== null;
  const canContinue = game.stacks.every((stack) => stack >= (game.type === 'blackjack' ? 10 : 50));
  const status = !connected
    ? 'Reconnecting…'
    : !opponent
      ? 'Waiting for an opponent.'
      : !opponent.connected
        ? 'Opponent disconnected.'
        : finished
          ? 'Hand complete.'
          : game.type === 'blackjack' && game.phase === 'betting'
            ? game.wagers[seat]
              ? 'Waiting for the other wager.'
              : 'Place your wager.'
            : game.type === 'blackjack' && game.phase === 'insurance'
              ? game.insurance[seat] === null
                ? 'Dealer shows an ace. Choose insurance or decline.'
                : 'Waiting for the other player.'
              : playable
                ? 'Your turn.'
                : `Waiting for ${opponent.nickname}.`;
  const blackjackLabels: Partial<Record<TableAction, string>> = {
    hit: 'Hit',
    stand: 'Stand',
    double: 'Double down',
    split: 'Split',
    surrender: 'Surrender',
    insurance: game.type === 'blackjack' ? `Insurance ${format(game.wagers[seat] / 2)}` : '',
    decline: 'Decline insurance',
  };

  return (
    <section className="rounded-3xl border border-emerald-500/30 bg-emerald-950 p-4 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">
            {game.type === 'blackjack'
              ? 'Blackjack · Dealer stands on soft 17'
              : `Texas Hold’em · ${['Preflop', 'Flop', 'Turn', 'River'][game.street]}`}
          </h2>
          <p className="mt-1 text-sm text-emerald-100" aria-live="polite">
            {status}
          </p>
        </div>
        {game.type === 'poker' && players.length === 2 && (
          <p className="rounded-full bg-black/30 px-3 py-1 text-sm">Pot · {format(game.pot)}</p>
        )}
      </div>
      {game.type === 'blackjack' && game.dealer.length > 0 && (
        <div className="mt-5 rounded-xl bg-black/20 p-3">
          <Hand label={`Dealer · ${game.dealerTotal}`} cards={game.dealer} />
        </div>
      )}
      {game.type === 'poker' && players.length === 2 && (
        <div className="mt-5 rounded-xl bg-black/20 p-3">
          <Hand
            label="Community cards"
            cards={game.board.length ? game.board : Array(5).fill(null)}
          />
        </div>
      )}
      <div className="my-5 grid grid-cols-2 gap-2 sm:gap-3">
        {[seat, 1 - seat].map((index) => (
          <div
            key={index}
            className="min-w-0 space-y-3 rounded-xl border border-emerald-500/20 p-3"
          >
            <div>
              <p className="break-words font-bold">
                {index === seat ? 'You' : (opponent?.nickname ?? 'Opponent')}
              </p>
              <p className="text-sm text-emerald-100">
                {format(
                  game.stacks[index] +
                    (game.type === 'poker' && players.length < 2 ? game.streetBets[index] : 0),
                )}{' '}
                chips
              </p>
            </div>
            {game.type === 'blackjack' ? (
              <>
                {game.phase === 'betting' && game.wagers[index] > 0 && (
                  <p className="text-xs">Wager · {format(game.wagers[index])}</p>
                )}
                {game.hands[index].map((hand, handIndex) => (
                  <div
                    key={handIndex}
                    className={`space-y-1 rounded-lg p-1 ${
                      game.phase === 'playing' &&
                      game.turn === index &&
                      game.handIndex === handIndex
                        ? 'ring-1 ring-amber-300'
                        : ''
                    }`}
                  >
                    <Hand label={`Hand ${handIndex + 1} · ${hand.total}`} cards={hand.cards} />
                    <p className="text-xs text-emerald-100">{format(hand.wager)} wagered</p>
                    {hand.outcome && <p className="text-sm capitalize">{hand.outcome}</p>}
                  </div>
                ))}
                {finished && (
                  <p className="text-sm">
                    {game.net[index] >= 0 ? '+' : ''}
                    {format(game.net[index])} this hand
                  </p>
                )}
                {finished && Boolean(game.insurance[index]) && (
                  <p className="text-xs">Insurance {game.insuranceWon ? 'won' : 'lost'}</p>
                )}
              </>
            ) : (
              players.length === 2 && (
                <>
                  <Hand
                    label={game.button === index ? 'Dealer · Small blind' : 'Big blind'}
                    cards={game.hands[index]}
                  />
                  {game.streetBets[index] > 0 && (
                    <p className="text-xs">{format(game.streetBets[index])} in this street</p>
                  )}
                </>
              )
            )}
          </div>
        ))}
      </div>
      {finished && (
        <div className="space-y-3" aria-live="polite">
          {game.type === 'poker' && (
            <p className="font-bold">
              {game.winner === 'draw'
                ? ''
                : game.winner === seat
                  ? 'You won · '
                  : 'Opponent won · '}
              {game.result === 'Fold' ? 'Hand ended with a fold' : game.result}
            </p>
          )}
          {canContinue ? (
            <button
              type="button"
              disabled={!connected || !opponent?.connected || me?.rematchRequested}
              onClick={onNext}
              className={buttonStyle}
            >
              {me?.rematchRequested ? 'Waiting for opponent…' : 'Next hand'}
            </button>
          ) : (
            <p className="text-sm text-emerald-100">
              A stack is below the table minimum. Open a new room for fresh chips.
            </p>
          )}
        </div>
      )}
      {available && game.type === 'blackjack' && game.actions.includes('wager') && (
        <Wager
          min={10}
          max={game.stacks[seat] - (game.stacks[seat] % 2)}
          even
          verb="Wager"
          onSubmit={(amount) => onAction('wager', amount)}
        />
      )}
      {available &&
        game.type === 'blackjack' &&
        game.actions.some((action) => action !== 'wager') && (
          <div className="flex flex-wrap gap-2">
            {game.actions
              .filter((action) => action !== 'wager')
              .map((action) => (
                <button
                  key={action}
                  type="button"
                  className={buttonStyle}
                  onClick={() => onAction(action)}
                >
                  {blackjackLabels[action]}
                </button>
              ))}
          </div>
        )}
      {playable && game.type === 'poker' && (
        <>
          <div className="flex flex-wrap gap-2">
            {game.toCall > 0 ? (
              <>
                <button type="button" className={buttonStyle} onClick={() => onAction('call')}>
                  Call {format(game.toCall)}
                </button>
                <button type="button" className={buttonStyle} onClick={() => onAction('fold')}>
                  Fold
                </button>
              </>
            ) : (
              <button type="button" className={buttonStyle} onClick={() => onAction('check')}>
                Check
              </button>
            )}
            {game.maxBetTo > Math.max(...game.streetBets) &&
              game.maxBetTo === game.stacks[seat] + game.streetBets[seat] && (
                <button
                  type="button"
                  className={buttonStyle}
                  onClick={() =>
                    onAction(game.streetBets.some(Boolean) ? 'raise' : 'bet', game.maxBetTo)
                  }
                >
                  All-in
                </button>
              )}
          </div>
          {game.maxBetTo > Math.max(...game.streetBets) && (
            <Wager
              key={`${game.street}-${game.streetBets.join('-')}`}
              min={game.minBetTo}
              max={game.maxBetTo}
              verb={game.streetBets.some(Boolean) ? 'Raise to' : 'Bet'}
              onSubmit={(amount) =>
                onAction(game.streetBets.some(Boolean) ? 'raise' : 'bet', amount)
              }
            />
          )}
        </>
      )}
    </section>
  );
}
