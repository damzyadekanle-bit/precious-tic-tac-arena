import assert from 'node:assert/strict';
import test from 'node:test';
import { blackjack, nextBlackjackHand } from '../src/games/blackjack.js';
import { nextPokerHand, poker } from '../src/games/poker.js';
import type { BlackjackState, Card, TableAction } from '../src/types/game.js';

const card = (rank: number, suit: Card['suit'] = 'hearts'): Card => ({ rank, suit });
const action = (move: TableAction, amount?: number) => ({
  type: 'table-action' as const,
  move,
  amount,
});

test('blackjack accepts custom wagers from both seats and hides the dealer hole card', () => {
  let state = blackjack.applyAction(nextBlackjackHand(), 0, action('wager', 100));
  assert.throws(() => blackjack.applyAction(state, 1, action('wager', 5_002)));
  state = blackjack.applyAction(state, 1, action('wager', 500));
  const board = blackjack.toPublicState(state, 0);
  assert.equal(board.type, 'blackjack');
  assert.deepEqual(board.wagers, [100, 500]);
  assert.equal(board.dealer.length, 2);
  if (board.winner === null) assert.equal(board.dealer[1], null);
});

function blackjackFixture(): BlackjackState {
  return {
    ...nextBlackjackHand(),
    phase: 'playing',
    turn: 0,
    dealer: [card(10), card(7)],
    hands: [
      [
        {
          cards: [card(8), card(8, 'clubs')],
          split: false,
          done: false,
          outcome: null,
          wager: 100,
        },
      ],
      [
        {
          cards: [card(10, 'clubs'), card(7, 'clubs')],
          split: false,
          done: false,
          outcome: null,
          wager: 200,
        },
      ],
    ],
    stacks: [4900, 4800],
    wagers: [100, 200],
    deck: [card(10, 'diamonds'), card(10, 'spades'), card(3)],
  };
}

test('blackjack splits and doubles with separate payouts and one extra card on double', () => {
  let state = blackjack.applyAction(blackjackFixture(), 0, action('split'));
  state = blackjack.applyAction(state, 0, action('double'));
  state = blackjack.applyAction(state, 0, action('stand'));
  state = blackjack.applyAction(state, 1, action('stand'));
  const result = blackjack.toPublicState(state, 0);
  assert.equal(result.type, 'blackjack');
  assert.deepEqual(
    result.hands[0].map((hand) => [hand.cards.length, hand.wager, hand.outcome]),
    [
      [3, 200, 'win'],
      [2, 100, 'win'],
    ],
  );
  assert.deepEqual(result.stacks, [5300, 5000]);
});

test('blackjack pays naturals at 3:2 and refunds half a surrendered wager', () => {
  const game = blackjackFixture();
  game.hands[0][0].cards = [card(14), card(11)];
  game.hands[0][0].done = true;
  game.turn = 1;
  const result = blackjack.toPublicState(blackjack.applyAction(game, 1, action('surrender')), 0);
  assert.equal(result.type, 'blackjack');
  assert.deepEqual(result.stacks, [5150, 4900]);
  assert.deepEqual(
    result.hands.map(([hand]) => hand.outcome),
    ['blackjack', 'surrender'],
  );
});

test('blackjack insurance pays 2:1 against a dealer natural', () => {
  const game = blackjackFixture();
  game.phase = 'insurance';
  game.dealer = [card(14), card(11)];
  let state = blackjack.applyAction(game, 0, action('insurance'));
  state = blackjack.applyAction(state, 1, action('decline'));
  const result = blackjack.toPublicState(state, 0);
  assert.equal(result.type, 'blackjack');
  assert.equal(result.insuranceWon, true);
  assert.deepEqual(result.stacks, [5000, 4800]);
});

test('heads-up Hold’em posts blinds and gives the big blind a preflop option', () => {
  const initial = nextPokerHand();
  assert.deepEqual(initial.stacks, [4975, 4950]);
  assert.deepEqual(initial.streetBets, [25, 50]);
  let state = poker.applyAction(initial, 0, action('call'));
  assert.equal(state.type, 'poker');
  assert.equal(state.street, 0);
  assert.equal(state.turn, 1);
  state = poker.applyAction(state, 1, action('check'));
  assert.equal(state.type, 'poker');
  assert.equal(state.street, 1);
  assert.equal(state.board.length, 3);
});

test('poker checks raise sizes, conceals cards on a fold, and conserves chips', () => {
  const initial = nextPokerHand();
  assert.throws(() => poker.applyAction(initial, 0, action('raise', 90)));
  const raised = poker.applyAction(initial, 0, action('raise', 250));
  assert.throws(() => poker.applyAction(raised, 1, action('raise', 400)));
  const finished = poker.applyAction(raised, 1, action('fold'));
  const view = poker.toPublicState(finished, 0);
  assert.equal(view.type, 'poker');
  assert.deepEqual(view.hands[1], [null, null]);
  assert.deepEqual(view.stacks, [5050, 4950]);
});

test('poker caps a short all-in at the effective stack and runs out the board after a call', () => {
  const initial = nextPokerHand(0, [8000, 2000]);
  assert.throws(() => poker.applyAction(initial, 0, action('raise', 2001)));
  const raised = poker.applyAction(initial, 0, action('raise', 2000));
  const finished = poker.toPublicState(poker.applyAction(raised, 1, action('call')), 0);
  assert.equal(finished.type, 'poker');
  assert.equal(finished.board.length, 5);
  assert.notEqual(finished.winner, null);
  assert.equal(finished.pot, 4000);
  assert.equal(finished.stacks[0] + finished.stacks[1], 10000);
  assert.ok(finished.hands[1].every(Boolean));
});

test('poker ranks an ace-low straight against a higher straight at showdown', () => {
  const initial = {
    ...nextPokerHand(),
    street: 3,
    streetBets: [0, 0],
    board: [card(14), card(2, 'clubs'), card(3), card(4, 'spades'), card(11)],
    hands: [
      [card(5), card(13, 'clubs')],
      [card(5, 'clubs'), card(6)],
    ],
  };
  const checked = poker.applyAction(initial, 0, action('check'));
  const result = poker.toPublicState(poker.applyAction(checked, 1, action('check')), 0);
  assert.equal(result.type, 'poker');
  assert.equal(result.winner, 1);
  assert.equal(result.result, 'Straight');
});
