import type { BlackjackState, Card } from '../types/game.js';
import type { GameAdapter } from './types.js';
import { shuffledCards } from './cards.js';

function value(cards: Card[]): number {
  const total = cards.reduce(
    (sum, card) => sum + (card.rank === 14 ? 1 : Math.min(card.rank, 10)),
    0,
  );
  return total <= 11 && cards.some((card) => card.rank === 14) ? total + 10 : total;
}

function blackjackHand(cards: Card[]): boolean {
  return cards.length === 2 && value(cards) === 21;
}

function settle(game: BlackjackState, dealer: Card[]): BlackjackState {
  const dealerTotal = value(dealer);
  const dealerNatural = blackjackHand(dealer);
  const outcomes = game.hands.map((hand) => {
    const total = value(hand);
    const natural = blackjackHand(hand);
    if (total > 21) return 'loss';
    if (dealerNatural) return natural ? 'push' : 'loss';
    if (natural || dealerTotal > 21 || total > dealerTotal) return 'win';
    return total === dealerTotal ? 'push' : 'loss';
  });
  const scores = outcomes.map((outcome) => ({ win: 2, push: 1, loss: 0 })[outcome]);
  const winner = scores[0] === scores[1] ? 'draw' : scores[0] > scores[1] ? 0 : 1;
  return { ...game, dealer, outcomes, winner };
}

export const blackjack: GameAdapter = {
  type: 'blackjack',
  minPlayers: 2,
  maxPlayers: 2,
  createInitialState(startingSeat = 0): BlackjackState {
    const deck = shuffledCards();
    return {
      type: 'blackjack',
      hands: [deck.splice(0, 2), deck.splice(0, 2)],
      dealer: deck.splice(0, 2),
      deck,
      turn: startingSeat,
      stood: [false, false],
      outcomes: [],
      winner: null,
    };
  },
  applyAction(state, seat, action) {
    if (
      state.type !== 'blackjack' ||
      state.winner !== null ||
      seat !== state.turn ||
      action.type !== 'table-action' ||
      (action.move !== 'hit' && action.move !== 'stand')
    )
      throw new Error('Choose Hit or Stand on your turn');

    const deck = [...state.deck];
    const hands = [...state.hands];
    const stood = [...state.stood];
    if (action.move === 'hit') {
      if (value(hands[seat]) >= 21) throw new Error('Stand to finish this hand');
      hands[seat] = [...hands[seat], deck.pop()!];
    }
    stood[seat] = action.move === 'stand' || value(hands[seat]) >= 21;
    const next = { ...state, deck, hands, stood };
    if (!stood[seat]) return next;
    if (!stood[1 - seat]) return { ...next, turn: 1 - seat };

    const dealer = state.dealer.filter((card): card is Card => card !== null);
    while (value(dealer) < 17 && hands.some((hand) => value(hand) <= 21)) dealer.push(deck.pop()!);
    return settle(next, dealer);
  },
  getResult(state) {
    return { winner: state.winner };
  },
  toPublicState(state) {
    if (state.type !== 'blackjack') throw new Error('Invalid game state');
    const dealer = state.winner === null ? [state.dealer[0], null] : state.dealer;
    return {
      type: state.type,
      hands: state.hands,
      turn: state.turn,
      stood: state.stood,
      outcomes: state.outcomes,
      winner: state.winner,
      dealer,
      totals: state.hands.map(value),
      dealerTotal: value(dealer.filter((card): card is Card => card !== null)),
    };
  },
};
