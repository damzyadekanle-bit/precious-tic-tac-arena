import type { Card, PokerState } from '../types/game.js';
import type { GameAdapter } from './types.js';
import { shuffledCards } from './cards.js';

const handNames = [
  'High card',
  'One pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
];

function rankFive(cards: Card[]): number[] {
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts].sort(([a, ac], [b, bc]) => bc - ac || b - a);
  const [first, second] = groups;
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const straight =
    groups.length === 5
      ? ranks[0] - ranks[4] === 4
        ? ranks[0]
        : ranks.join(',') === '14,5,4,3,2'
          ? 5
          : 0
      : 0;
  if (straight && flush) return [8, straight];
  if (first[1] === 4) return [7, first[0], second[0]];
  if (first[1] === 3 && second[1] === 2) return [6, first[0], second[0]];
  if (flush) return [5, ...ranks];
  if (straight) return [4, straight];
  if (first[1] === 3) return [3, ...groups.map(([rank]) => rank)];
  if (second[1] === 2) return [2, ...groups.map(([rank]) => rank)];
  if (first[1] === 2) return [1, ...groups.map(([rank]) => rank)];
  return [0, ...ranks];
}

function compare(a: number[], b: number[]): number {
  for (let index = 0; index < a.length; index++) {
    const difference = a[index] - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function bestHand(cards: Card[]): number[] {
  let best = [-1];
  for (let first = 0; first < cards.length - 1; first++) {
    for (let second = first + 1; second < cards.length; second++) {
      const rank = rankFive(cards.filter((_, index) => index !== first && index !== second));
      if (compare(rank, best) > 0) best = rank;
    }
  }
  return best;
}

function settle(game: PokerState, winner: number | 'draw', result: string): PokerState {
  const chipScores = game.chipScores.map(
    (score, seat) =>
      score -
      game.committed[seat] +
      (winner === 'draw' ? game.pot / 2 : winner === seat ? game.pot : 0),
  );
  return { ...game, winner, result, chipScores };
}

function addBet(game: PokerState, seat: number, stake: number): PokerState {
  const committed = [...game.committed];
  committed[seat] += stake;
  return { ...game, committed, pot: game.pot + stake };
}

function finishStreet(game: PokerState): PokerState {
  if (game.street === 3) {
    const [first, second] = game.hands.map((hand) =>
      bestHand([...game.board, ...hand.filter((card): card is Card => card !== null)]),
    );
    const comparison = compare(first, second);
    const winner = comparison === 0 ? 'draw' : comparison > 0 ? 0 : 1;
    const handName = handNames[(winner === 1 ? second : first)[0]];
    return settle(game, winner, winner === 'draw' ? `Split pot · ${handName}` : handName);
  }

  const deck = [...game.deck];
  const board = [...game.board, ...deck.splice(0, game.street === 0 ? 3 : 1)];
  return { ...game, deck, board, street: game.street + 1, turn: 1 - game.button, checked: false };
}

export function nextPokerHand(button = 0, chipScores = [0, 0]): PokerState {
  const deck = shuffledCards();
  return {
    type: 'poker',
    hands: [deck.splice(0, 2), deck.splice(0, 2)],
    deck,
    button,
    board: [],
    street: 0,
    turn: button,
    checked: false,
    toCall: false,
    pot: 2,
    chipScores,
    committed: [1, 1],
    winner: null,
    result: null,
  };
}

export const poker: GameAdapter = {
  type: 'poker',
  minPlayers: 2,
  maxPlayers: 2,
  createInitialState: nextPokerHand,
  applyAction(state, seat, action) {
    if (
      state.type !== 'poker' ||
      state.winner !== null ||
      seat !== state.turn ||
      action.type !== 'table-action'
    )
      throw new Error('Wait for your turn');

    const stake = state.street < 2 ? 2 : 4;
    if (state.toCall) {
      if (action.move === 'fold') return settle(state, 1 - seat, 'Fold');
      if (action.move === 'call')
        return finishStreet({ ...addBet(state, seat, stake), toCall: false });
    } else {
      if (action.move === 'check')
        return state.checked ? finishStreet(state) : { ...state, checked: true, turn: 1 - seat };
      if (action.move === 'bet')
        return { ...addBet(state, seat, stake), toCall: true, turn: 1 - seat };
    }
    throw new Error('Choose an available action');
  },
  getResult(state) {
    return { winner: state.winner };
  },
  toPublicState(state, viewerSeat) {
    if (state.type !== 'poker') throw new Error('Invalid game state');
    const showdown = state.winner !== null && state.result !== 'Fold';
    return {
      type: state.type,
      board: state.board,
      street: state.street,
      turn: state.turn,
      checked: state.checked,
      toCall: state.toCall,
      pot: state.pot,
      chipScores: state.chipScores,
      result: state.result,
      winner: state.winner,
      hands: state.hands.map((hand, seat) =>
        showdown || seat === viewerSeat ? hand : [null, null],
      ),
    };
  },
};
