import assert from 'node:assert/strict';
import test from 'node:test';
import { drawAndGuess, nextDrawing } from '../src/games/drawAndGuess.js';

test('draw-and-guess keeps the prompt private from the guesser and accepts a correct guess', () => {
  let state = drawAndGuess.createInitialState(0);
  const artistView = drawAndGuess.toPublicState(state, 0);
  const guesserView = drawAndGuess.toPublicState(state, 1);
  assert.equal(guesserView.prompt, null);
  assert.ok(artistView.prompt);
  state = drawAndGuess.applyAction(state, 1, { type: 'guess', guess: artistView.prompt! });
  assert.deepEqual(drawAndGuess.getResult(state), { winner: 1 });
});

test('draw-and-guess rejects strokes from a guesser', () => {
  const state = drawAndGuess.createInitialState(0);
  assert.throws(
    () =>
      drawAndGuess.applyAction(state, 1, {
        type: 'draw-stroke',
        stroke: { x: 0, y: 0, toX: 1, toY: 1 },
      }),
    /artist/,
  );
});

test('a room sees every prompt before a repeat, including across the shuffle boundary', () => {
  const prompts = new Set<string>();
  const categories = new Set<string>();
  let round = nextDrawing(0);
  for (let index = 0; index < 96; index++) {
    assert.equal(prompts.has(round.prompt), false);
    prompts.add(round.prompt);
    categories.add(round.category);
    if (index < 95) round = nextDrawing(1 - round.artistSeat, round);
  }
  assert.equal(categories.size, 8);
  assert.notEqual(nextDrawing(1 - round.artistSeat, round).prompt, round.prompt);
});

test('batched strokes stay ordered and the prompt pool stays server-side', () => {
  const initial = { ...nextDrawing(0), endsAt: 123 };
  const strokes = [
    { x: 0, y: 0, toX: 1, toY: 1 },
    { x: 1, y: 1, toX: 0, toY: 0 },
  ];
  const state = drawAndGuess.applyAction(initial, 0, { type: 'draw-strokes', strokes, round: 123 });
  const view = drawAndGuess.toPublicState(state, 1);
  assert.equal(view.type, 'draw-and-guess');
  if (view.type === 'draw-and-guess') assert.deepEqual(view.strokes, strokes);
  assert.equal('remainingPrompts' in view, false);
});
