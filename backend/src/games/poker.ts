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

export const pokerMinimum = 50;
const smallBlind = 25;
const startingChips = 5_000;

function settle(game: PokerState, winner: number | 'draw', result: string): PokerState {
  const stacks = [...game.stacks];
  if (winner === 'draw') {
    stacks[game.button] += Math.floor(game.pot / 2);
    stacks[1 - game.button] += Math.ceil(game.pot / 2);
  } else {
    stacks[winner] += game.pot;
  }
  return { ...game, winner, result, stacks, turn: -1 };
}

function pay(game: PokerState, seat: number, amount: number): PokerState {
  const stacks = [...game.stacks];
  const streetBets = [...game.streetBets];
  stacks[seat] -= amount;
  streetBets[seat] += amount;
  return { ...game, stacks, streetBets, pot: game.pot + amount };
}

function showdown(game: PokerState): PokerState {
  const [first, second] = game.hands.map((hand) => bestHand([...game.board, ...hand]));
  const comparison = compare(first, second);
  const winner = comparison === 0 ? 'draw' : comparison > 0 ? 0 : 1;
  const handName = handNames[(winner === 1 ? second : first)[0]];
  return settle(game, winner, winner === 'draw' ? `Split pot · ${handName}` : handName);
}

function dealStreet(game: PokerState): PokerState {
  const deck = [...game.deck];
  deck.shift();
  const board = [...game.board, ...deck.splice(0, game.street === 0 ? 3 : 1)];
  return {
    ...game,
    deck,
    board,
    street: game.street + 1,
    turn: 1 - game.button,
    acted: false,
    streetBets: [0, 0],
    lastRaise: pokerMinimum,
  };
}

function finishStreet(game: PokerState): PokerState {
  if (game.stacks.includes(0)) {
    while (game.street < 3) game = dealStreet(game);
    return showdown(game);
  }
  return game.street === 3 ? showdown(game) : dealStreet(game);
}

function bettingLimits(game: PokerState, seat: number) {
  const current = Math.max(...game.streetBets);
  const maxBetTo = Math.min(
    game.streetBets[seat] + game.stacks[seat],
    game.streetBets[1 - seat] + game.stacks[1 - seat],
  );
  const minBetTo = Math.min(current + game.lastRaise, maxBetTo);
  return { current, toCall: current - game.streetBets[seat], minBetTo, maxBetTo };
}

export function nextPokerHand(button = 0, stacks = [startingChips, startingChips]): PokerState {
  const deck = shuffledCards();
  const game: PokerState = {
    type: 'poker',
    hands: [deck.splice(0, 2), deck.splice(0, 2)],
    deck,
    button,
    board: [],
    street: 0,
    turn: button,
    acted: false,
    lastRaise: pokerMinimum,
    pot: 0,
    stacks,
    streetBets: [0, 0],
    winner: null,
    result: null,
  };
  return pay(pay(game, button, smallBlind), 1 - button, pokerMinimum);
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

    const { current, toCall, minBetTo, maxBetTo } = bettingLimits(state, seat);
    const other = 1 - seat;
    switch (action.move) {
      case 'fold':
        if (toCall > 0) return settle(state, other, 'Fold');
        break;
      case 'call':
        if (toCall > 0) {
          const next = pay(state, seat, toCall);
          if (state.acted || next.stacks.includes(0)) return finishStreet(next);
          return { ...next, turn: other, acted: true };
        }
        break;
      case 'check':
        if (toCall === 0)
          return state.acted ? finishStreet(state) : { ...state, turn: other, acted: true };
        break;
      case 'bet':
      case 'raise': {
        if ((action.move === 'bet') !== (current === 0)) break;
        const target = action.amount ?? 0;
        if (
          !Number.isSafeInteger(target) ||
          target <= current ||
          target < minBetTo ||
          target > maxBetTo
        )
          throw new Error(`Choose a wager between ${minBetTo} and ${maxBetTo} chips`);
        return {
          ...pay(state, seat, target - state.streetBets[seat]),
          turn: other,
          acted: true,
          lastRaise: Math.max(state.lastRaise, target - current),
        };
      }
    }
    throw new Error('Choose an available Poker action');
  },
  getResult(state) {
    return { winner: state.winner };
  },
  toPublicState(state, viewerSeat) {
    if (state.type !== 'poker') throw new Error('Invalid game state');
    const showdown = state.winner !== null && state.result !== 'Fold';
    const limits =
      state.turn >= 0 ? bettingLimits(state, state.turn) : { toCall: 0, minBetTo: 0, maxBetTo: 0 };
    return {
      type: state.type,
      board: state.board,
      street: state.street,
      turn: state.turn,
      button: state.button,
      streetBets: state.streetBets,
      toCall: limits.toCall,
      minBetTo: limits.minBetTo,
      maxBetTo: limits.maxBetTo,
      pot: state.pot,
      stacks: state.stacks,
      result: state.result,
      winner: state.winner,
      hands: state.hands.map((hand, seat) =>
        showdown || seat === viewerSeat ? hand : [null, null],
      ),
    };
  },
};
