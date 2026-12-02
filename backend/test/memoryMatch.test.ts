import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryMatch } from '../src/games/memoryMatch.js';
import type { MemoryMatchState } from '../src/types/game.js';

function fixedGame(): MemoryMatchState {
  return {
    type: 'memory-match',
    deck: ['A', 'A', 'B', 'B'],
    revealed: [],
    matchedBy: Array(4).fill(null),
    turn: 0,
    winner: null,
    pairScores: [0, 0],
    pendingMismatch: false,
  };
}

test('memory match hides face-down card values from public state', () => {
  const publicState = memoryMatch.toPublicState(fixedGame());
  assert.equal(publicState.type, 'memory-match');
  if (publicState.type === 'memory-match')
    assert.deepEqual(publicState.cards, [null, null, null, null]);
});

test('memory match awards pairs and keeps the turn after a match', () => {
  let state = memoryMatch.applyAction(fixedGame(), 0, { type: 'flip', index: 0 });
  state = memoryMatch.applyAction(state, 0, { type: 'flip', index: 1 });
  assert.equal(state.type, 'memory-match');
  if (state.type === 'memory-match') {
    assert.deepEqual(state.pairScores, [1, 0]);
    assert.equal(state.turn, 0);
  }
});

test('memory match reveals a mismatch and blocks flips until the cards hide', () => {
  let state = memoryMatch.applyAction(fixedGame(), 0, { type: 'flip', index: 0 });
  state = memoryMatch.applyAction(state, 0, { type: 'flip', index: 2 });
  assert.equal(state.type, 'memory-match');
  if (state.type === 'memory-match') {
    assert.equal(state.turn, 1);
    assert.equal(state.pendingMismatch, true);
  }
  assert.deepEqual(memoryMatch.toPublicState(state), {
    ...memoryMatch.toPublicState(fixedGame()),
    cards: ['A', null, 'B', null],
    revealed: [0, 2],
    turn: 1,
    pendingMismatch: true,
  });
  assert.throws(() => memoryMatch.applyAction(state, 1, { type: 'flip', index: 1 }), /Wait/);

  state = memoryMatch.applyAction(state, -1, { type: 'hide-mismatch' });
  assert.deepEqual(memoryMatch.toPublicState(state), {
    ...memoryMatch.toPublicState(fixedGame()),
    turn: 1,
  });
  assert.doesNotThrow(() => memoryMatch.applyAction(state, 1, { type: 'flip', index: 1 }));
});

test('each difficulty deals a larger deck containing exactly one pair per symbol', () => {
  for (const [level, cards] of [
    [1, 12],
    [2, 20],
    [3, 30],
  ] as const) {
    const state = memoryMatch.createInitialState(1, level);
    assert.equal(state.deck.length, cards);
    assert.equal(state.matchedBy.length, cards);
    const symbols = new Set(state.deck);
    assert.equal(symbols.size, cards / 2);
    for (const symbol of symbols)
      assert.equal(state.deck.filter((card) => card === symbol).length, 2);
    assert.equal(memoryMatch.toPublicState(state).level, level);
    assert.equal(state.turn, 1);
  }
});
