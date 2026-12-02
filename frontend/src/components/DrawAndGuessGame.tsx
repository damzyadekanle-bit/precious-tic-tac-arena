import { useEffect, useRef, useState } from 'react';
import type { DrawAndGuessState, DrawStroke, GameAction, PublicPlayer } from '../types/game';

type DrawingAction = Extract<GameAction, { type: 'draw-strokes' | 'guess' }>;

export function DrawAndGuessGame({
  game,
  me,
  disabled = false,
  reconnecting = false,
  onAction,
}: {
  game: DrawAndGuessState;
  me?: PublicPlayer;
  disabled?: boolean;
  reconnecting?: boolean;
  onAction: (action: DrawingAction) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previous = useRef<{ x: number; y: number } | null>(null);
  const pointer = useRef<number | null>(null);
  const pending = useRef<DrawStroke[]>([]);
  const frame = useRef<number | null>(null);
  const rendered = useRef({ round: game.endsAt, count: 0 });
  const [guess, setGuess] = useState('');
  const [, setClock] = useState(0);
  const artist = me?.seat === game.artistSeat;

  useEffect(() => {
    const timer = window.setInterval(() => setClock((value) => value + 1), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      pending.current = [];
      previous.current = null;
      pointer.current = null;
    },
    [game.endsAt, disabled],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (rendered.current.round !== game.endsAt || rendered.current.count > game.strokes.length) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      rendered.current = { round: game.endsAt, count: 0 };
    }
    const strokes = game.strokes.slice(rendered.current.count);
    if (!strokes.length) return;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const stroke of strokes) {
      ctx.moveTo(stroke.x * canvas.width, stroke.y * canvas.height);
      ctx.lineTo(stroke.toX * canvas.width, stroke.toY * canvas.height);
    }
    ctx.stroke();
    rendered.current.count = game.strokes.length;
  }, [game.endsAt, game.strokes]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    return {
      x: clamp((event.clientX - rect.left) / rect.width),
      y: clamp((event.clientY - rect.top) / rect.height),
    };
  }

  function draw(event: React.PointerEvent<HTMLCanvasElement>) {
    const round = game.endsAt;
    if (disabled || !artist || !round || !previous.current || pointer.current !== event.pointerId)
      return;

    const next = point(event);
    if (pending.current.length < 63) {
      pending.current.push({ ...previous.current, toX: next.x, toY: next.y });
    } else {
      const last = pending.current[62];
      last.toX = next.x;
      last.toY = next.y;
    }
    previous.current = next;
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const strokes = pending.current;
      pending.current = [];
      if (strokes.length) onAction({ type: 'draw-strokes', strokes, round });
    });
  }

  const seconds = game.endsAt ? Math.max(0, Math.ceil((game.endsAt - Date.now()) / 1000)) : 0;
  return (
    <section className="mx-auto w-full max-w-xl rounded-3xl border border-white/10 bg-white/5 p-5 shadow-2xl sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-amber-300">
            {artist ? 'Your prompt' : 'Guess the drawing'}
          </p>
          <h2 className="mt-1 text-2xl font-black">
            {artist ? game.prompt : `${game.category} · ${game.wordLength} letters`}
          </h2>
        </div>
        <span className="rounded-full bg-zinc-900 px-3 py-2 font-bold">{seconds}s</span>
      </div>
      <canvas
        ref={canvasRef}
        width={700}
        height={500}
        onPointerDown={(event) => {
          if (disabled || !artist || pointer.current !== null || event.button !== 0) return;
          pointer.current = event.pointerId;
          previous.current = point(event);
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={draw}
        onLostPointerCapture={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = null;
          previous.current = null;
        }}
        className={`mt-5 aspect-[7/5] w-full touch-none rounded-2xl border border-white/10 bg-zinc-950 ${artist && !disabled ? 'cursor-crosshair' : ''}`}
        aria-label="Shared drawing canvas"
      />
      {disabled ? (
        <p className="mt-4 text-center text-sm text-zinc-400">
          {reconnecting
            ? 'Reconnecting…'
            : game.winner === null
              ? 'Share the room code to start playing.'
              : 'Round complete.'}
        </p>
      ) : artist ? (
        <p className="mt-4 text-center text-sm text-zinc-400">
          Draw the prompt. Your opponent is guessing.
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!guess.trim()) return;
            onAction({ type: 'guess', guess });
            setGuess('');
          }}
          className="mt-4 flex gap-2"
        >
          <input
            aria-label="Your guess"
            value={guess}
            maxLength={80}
            onChange={(event) => setGuess(event.target.value)}
            placeholder="Enter your guess"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 outline-none focus:border-amber-300"
          />
          <button className="rounded-xl bg-amber-300 px-5 font-bold text-zinc-950">Guess</button>
        </form>
      )}
    </section>
  );
}
