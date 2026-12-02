import type {
  BlackjackTable,
  Card,
  PokerTable,
  PublicPlayer,
  PublicRoom,
  TableAction,
} from '../types/game';

const suits: Record<Card['suit'], string> = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };
const faces: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

function Hand({ label, cards }: { label: string; cards: Array<Card | null> }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 truncate text-sm font-medium text-emerald-100">{label}</h3>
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

export function CardTable({
  game,
  players,
  scores,
  me,
  active,
  connected,
  onAction,
}: {
  game: BlackjackTable | PokerTable;
  players: PublicPlayer[];
  scores: PublicRoom['scores'];
  me?: PublicPlayer;
  active: boolean;
  connected: boolean;
  onAction: (move: TableAction) => void;
}) {
  const opponent = players.find((player) => player.seat !== me?.seat);
  const seats = me?.seat === 1 ? [1, 0] : [0, 1];
  const myTurn = active && connected && game.turn === me?.seat && Boolean(opponent?.connected);
  const betSize = game.type === 'poker' && game.street >= 2 ? 4 : 2;
  const actions: Array<{ move: TableAction; label: string }> =
    game.type === 'blackjack'
      ? [
          { move: 'hit', label: 'Hit' },
          { move: 'stand', label: 'Stand' },
        ]
      : game.toCall
        ? [
            { move: 'call', label: `Call ${betSize}` },
            { move: 'fold', label: 'Fold' },
          ]
        : [
            { move: 'check', label: 'Check' },
            { move: 'bet', label: `Bet ${betSize}` },
          ];
  const message = !connected
    ? 'Reconnecting…'
    : !opponent
      ? 'Waiting for an opponent.'
      : game.winner !== null
        ? 'Hand complete.'
        : !opponent.connected
          ? 'Opponent disconnected.'
          : myTurn
            ? 'Your turn.'
            : `Waiting for ${opponent.nickname}.`;

  return (
    <section className="rounded-3xl border border-emerald-500/30 bg-emerald-950 p-4 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">
            {game.type === 'blackjack'
              ? 'Dealer stands on 17'
              : ['Preflop', 'Flop', 'Turn', 'River'][game.street]}
          </h2>
          <p className="mt-1 text-sm text-emerald-100" aria-live="polite">
            {message}
          </p>
        </div>
        {game.type === 'poker' && (
          <p className="rounded-full bg-black/30 px-3 py-1 text-sm">Pot · {game.pot} chips</p>
        )}
      </div>
      {players.length === 2 && (
        <>
          <div className="mt-6 min-h-20 rounded-xl bg-black/20 p-3">
            {game.type === 'blackjack' ? (
              <Hand label={`Dealer · ${game.dealerTotal}`} cards={game.dealer} />
            ) : game.board.length > 0 ? (
              <Hand label="Community cards" cards={game.board} />
            ) : (
              <p className="text-sm text-emerald-100">Community cards appear after preflop.</p>
            )}
          </div>
          <div className="my-5 grid grid-cols-2 gap-3">
            {seats.map((seat) => {
              const name = seat === me?.seat ? 'You' : (opponent?.nickname ?? 'Opponent');
              const outcome = game.type === 'blackjack' ? game.outcomes[seat] : null;
              return (
                <div key={seat} className="rounded-xl border border-emerald-500/20 p-3">
                  <Hand
                    label={game.type === 'blackjack' ? `${name} · ${game.totals[seat]}` : name}
                    cards={game.hands[seat]}
                  />
                  {outcome && <p className="mt-2 text-sm capitalize">{outcome} vs. dealer</p>}
                  <p className="mt-2 text-xs text-emerald-100">
                    {game.type === 'poker'
                      ? `${game.chipScores[seat]} net chips`
                      : `${scores.wins[seat]} round wins`}
                  </p>
                </div>
              );
            })}
          </div>
          {game.type === 'poker' && game.result && (
            <p className="mb-3 text-sm text-emerald-100">
              {game.result === 'Fold' ? 'Hand ended with a fold.' : game.result}
            </p>
          )}
          {game.winner === null && (
            <div className="flex flex-wrap gap-2">
              {actions.map(({ move, label }) => (
                <button
                  key={move}
                  type="button"
                  disabled={
                    !myTurn ||
                    (move === 'hit' &&
                      game.type === 'blackjack' &&
                      game.totals[me?.seat ?? 0] >= 21)
                  }
                  onClick={() => onAction(move)}
                  className="rounded-xl bg-emerald-200 px-4 py-2 font-bold text-emerald-950 hover:bg-white disabled:opacity-40"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-emerald-100">{scores.draws} tied rounds</p>
        </>
      )}
    </section>
  );
}
