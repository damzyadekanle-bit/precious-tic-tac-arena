import type { PublicPlayer, PublicRoom, RockPaperScissorsState, RpsChoice } from '../types/game';

const icons: Record<RpsChoice, string> = { rock: '🪨', paper: '📄', scissors: '✂️' };
const choices = Object.keys(icons) as RpsChoice[];

export function RockPaperScissorsGame({
  game,
  players,
  scores,
  me,
  disabled,
  reconnecting,
  onChoose,
}: {
  game: RockPaperScissorsState;
  players: PublicPlayer[];
  scores: PublicRoom['scores'];
  me?: PublicPlayer;
  disabled: boolean;
  reconnecting: boolean;
  onChoose: (choice: RpsChoice) => void;
}) {
  const mine = me ? game.choices[me.seat] : null;
  const last = game.previous;
  const seats = me?.seat === 1 ? [1, 0] : [0, 1];
  const opponent = players.find((player) => player.seat !== me?.seat);

  return (
    <section className="mx-auto w-full max-w-md rounded-3xl border border-white/10 bg-white/5 p-6 text-center shadow-2xl">
      <h2 className="text-2xl font-black">Round {game.round ?? 1}</h2>
      <p className="mt-2 text-sm text-zinc-400" aria-live="polite">
        {reconnecting
          ? 'Reconnecting…'
          : !opponent
            ? 'Waiting for an opponent.'
            : !opponent.connected
              ? 'Opponent disconnected.'
              : mine
                ? 'Choice locked. Waiting for your opponent.'
                : 'Choose rock, paper, or scissors.'}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        {seats.map((seat) => {
          const label =
            me?.seat === seat
              ? 'You'
              : (players.find((p) => p.seat === seat)?.nickname ?? 'Opponent');
          const revealed = last?.choices[seat];
          return (
            <div key={seat} className="min-w-0 rounded-2xl border border-white/10 bg-zinc-900 p-3">
              <p className="truncate font-semibold">{label}</p>
              <p className="mt-3 text-4xl" aria-hidden="true">
                {revealed ? icons[revealed] : '—'}
              </p>
              <p className="mt-2 text-sm capitalize text-zinc-300">
                {revealed ?? 'Awaiting first reveal'}
              </p>
              <p className="mt-2 text-sm font-bold text-amber-300">{scores.wins[seat] ?? 0} wins</p>
            </div>
          );
        })}
      </div>
      <p className="mt-3 min-h-5 text-sm text-zinc-300" aria-live="polite">
        {last
          ? `Round ${game.round - 1} · ${
              last.winner === 'draw'
                ? 'Draw'
                : last.winner === me?.seat
                  ? 'You won'
                  : 'Opponent won'
            } · ${scores.draws} draws`
          : ''}
      </p>
      <div className="mt-5 grid grid-cols-3 gap-2">
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            disabled={disabled || !opponent?.connected || Boolean(mine)}
            onClick={() => onChoose(choice)}
            aria-pressed={mine === choice}
            className="rounded-xl border border-white/10 bg-zinc-900 px-2 py-3 text-3xl hover:border-amber-300 disabled:opacity-50 aria-pressed:border-amber-300"
          >
            <span aria-hidden="true">{icons[choice]}</span>
            <span className="mt-1 block text-sm capitalize">{choice}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
