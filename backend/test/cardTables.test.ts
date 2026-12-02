import assert from 'node:assert/strict';
import test from 'node:test';
import { blackjack } from '../src/games/blackjack.js';
import { nextPokerHand, poker } from '../src/games/poker.js';
import type { Card } from '../src/types/game.js';

const card = (rank: number, suit: Card['suit'] = 'hearts'): Card => ({ rank, suit });

test('blackjack keeps the dealer hole card private and handles naturals and soft aces', () => {
  const initial = {
    ...blackjack.createInitialState(),
    type: 'blackjack' as const,
    dealer: [card(14), card(6)],
    hands: [
      [card(14), card(13)],
      [card(10), card(7)],
    ],
    deck: [],
    turn: 0,
    stood: [false, false],
    outcomes: [],
  };
  const before = blackjack.toPublicState(initial);
  assert.equal(before.type, 'blackjack');
  assert.deepEqual(before.dealer, [card(14), null]);
  let state = blackjack.applyAction(initial, 0, { type: 'table-action', move: 'stand' });
  state = blackjack.applyAction(state, 1, { type: 'table-action', move: 'stand' });
  const after = blackjack.toPublicState(state);
  assert.equal(after.type, 'blackjack');
  assert.equal(after.dealerTotal, 17);
  assert.deepEqual(after.outcomes, ['win', 'push']);
  assert.equal(after.winner, 0);
});

test('poker hides hole cards and ranks an ace-low straight against a higher straight', () => {
  const initial = {
    ...nextPokerHand(),
    street: 3,
    board: [card(14), card(2, 'clubs'), card(3), card(4, 'spades'), card(11)],
    hands: [
      [card(5), card(13, 'clubs')],
      [card(5, 'clubs'), card(6)],
    ],
  };
  const before = poker.toPublicState(initial, 0);
  assert.equal(before.type, 'poker');
  assert.deepEqual(before.hands[1], [null, null]);
  let state = poker.applyAction(initial, 0, { type: 'table-action', move: 'check' });
  state = poker.applyAction(state, 1, { type: 'table-action', move: 'check' });
  const after = poker.toPublicState(state, 0);
  assert.equal(after.type, 'poker');
  assert.equal(after.winner, 1);
  assert.equal(after.result, 'Straight');
  assert.deepEqual(after.hands, initial.hands);
  assert.deepEqual(after.chipScores, [-1, 1]);
});

test('poker awards the pot after a fold and keeps the folded hand private', () => {
  let state = poker.applyAction(nextPokerHand(0, [3, -3]), 0, {
    type: 'table-action',
    move: 'bet',
  });
  state = poker.applyAction(state, 1, { type: 'table-action', move: 'fold' });
  const after = poker.toPublicState(state, 0);
  assert.equal(after.type, 'poker');
  assert.equal(after.winner, 0);
  assert.deepEqual(after.hands[1], [null, null]);
  assert.deepEqual(after.chipScores, [4, -4]);
});
