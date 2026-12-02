import type {
  BlackjackHand,
  BlackjackOutcome,
  BlackjackState,
  Card,
  TableAction,
} from '../types/game.js';
import type { GameAdapter } from './types.js';
import { shuffled, shuffledCards } from './cards.js';

export const blackjackMinimum = 10;
const startingChips = 5_000;
const maxHands = 4;

function value(cards: Card[]): number {
  const total = cards.reduce(
    (sum, card) => sum + (card.rank === 14 ? 1 : Math.min(card.rank, 10)),
    0,
  );
  return total <= 11 && cards.some((card) => card.rank === 14) ? total + 10 : total;
}

function natural(cards: Card[]): boolean {
  return cards.length === 2 && value(cards) === 21;
}

function payout(hand: BlackjackHand, dealer: Card[]): [BlackjackOutcome, number] {
  const total = value(hand.cards);
  const dealerTotal = value(dealer);
  const blackjack = !hand.split && natural(hand.cards);
  if (hand.outcome === 'surrender') return ['surrender', hand.wager / 2];
  if (total > 21) return ['bust', 0];
  if (natural(dealer)) return blackjack ? ['push', hand.wager] : ['loss', 0];
  if (blackjack) return ['blackjack', hand.wager * 2.5];
  if (dealerTotal > 21 || total > dealerTotal) return ['win', hand.wager * 2];
  return total === dealerTotal ? ['push', hand.wager] : ['loss', 0];
}

function settle(game: BlackjackState): BlackjackState {
  const insuranceWon = natural(game.dealer);
  const stacks = [...game.stacks];
  const hands = game.hands.map((group, seat) => {
    if (insuranceWon) stacks[seat] += (game.insurance[seat] ?? 0) * 3;
    return group.map((hand) => {
      const [outcome, returned] = payout(hand, game.dealer);
      stacks[seat] += returned;
      return { ...hand, done: true, outcome };
    });
  });
  const net = stacks.map((stack, seat) => stack - game.openingStacks[seat]);
  const winner = net[0] === net[1] ? 'draw' : net[0] > net[1] ? 0 : 1;
  return { ...game, hands, stacks, net, insuranceWon, winner, phase: 'settled', turn: -1 };
}

function advance(game: BlackjackState): BlackjackState {
  for (const seat of [game.openingSeat, 1 - game.openingSeat]) {
    const handIndex = game.hands[seat].findIndex((hand) => !hand.done);
    if (handIndex !== -1) return { ...game, phase: 'playing', turn: seat, handIndex };
  }
  const needsDealer = game.hands
    .flat()
    .some(
      (hand) =>
        hand.outcome !== 'surrender' &&
        value(hand.cards) <= 21 &&
        (hand.split || !natural(hand.cards)),
    );
  while (needsDealer && value(game.dealer) < 17) game.dealer.push(game.deck.pop()!);
  return settle(game);
}

function newHand(cards: Card[], wager: number, split = false, splitAces = false): BlackjackHand {
  return { cards, wager, split, done: splitAces || value(cards) >= 21, outcome: null };
}

function playerActions(game: BlackjackState, seat: number): TableAction[] {
  if (game.phase === 'betting' && game.wagers[seat] === 0) return ['wager'];
  if (game.phase === 'insurance' && game.insurance[seat] === null)
    return game.stacks[seat] >= game.wagers[seat] / 2 ? ['insurance', 'decline'] : ['decline'];
  if (game.phase !== 'playing' || game.turn !== seat) return [];

  const group = game.hands[seat];
  const hand = group[game.handIndex];
  const actions: TableAction[] = ['hit', 'stand'];
  if (hand.cards.length !== 2) return actions;
  if (!hand.split) actions.push('surrender');
  if (game.stacks[seat] >= hand.wager) {
    actions.push('double');
    if (group.length < maxHands && hand.cards[0].rank === hand.cards[1].rank) actions.push('split');
  }
  return actions;
}

export function nextBlackjackHand(
  openingSeat = 0,
  stacks = [startingChips, startingChips],
): BlackjackState {
  return {
    type: 'blackjack',
    phase: 'betting',
    deck: [],
    dealer: [],
    hands: [[], []],
    turn: -1,
    handIndex: 0,
    openingSeat,
    openingStacks: [...stacks],
    stacks: [...stacks],
    wagers: [0, 0],
    insurance: [null, null],
    insuranceWon: false,
    net: [0, 0],
    winner: null,
  };
}

export const blackjack: GameAdapter = {
  type: 'blackjack',
  minPlayers: 2,
  maxPlayers: 2,
  createInitialState: nextBlackjackHand,
  applyAction(state, seat, action) {
    if (
      state.type !== 'blackjack' ||
      action.type !== 'table-action' ||
      !playerActions(state, seat).includes(action.move)
    )
      throw new Error('Choose an available Blackjack action');

    const game = structuredClone(state);
    switch (action.move) {
      case 'wager': {
        const amount = action.amount ?? 0;
        if (
          !Number.isSafeInteger(amount) ||
          amount < blackjackMinimum ||
          amount % 2 !== 0 ||
          amount > game.stacks[seat]
        )
          throw new Error('Choose an even wager of at least 10 chips within your stack');
        game.wagers[seat] = amount;
        game.stacks[seat] -= amount;
        if (!game.wagers.every(Boolean)) return game;

        game.deck = shuffled([...shuffledCards(), ...shuffledCards()]);
        game.hands = game.wagers.map((wager) => [
          newHand([game.deck.pop()!, game.deck.pop()!], wager),
        ]);
        game.dealer = [game.deck.pop()!, game.deck.pop()!];
        if (game.dealer[0].rank === 14) return { ...game, phase: 'insurance' };
        return natural(game.dealer) ? settle(game) : advance(game);
      }
      case 'insurance':
      case 'decline':
        game.insurance[seat] = action.move === 'insurance' ? game.wagers[seat] / 2 : 0;
        game.stacks[seat] -= game.insurance[seat];
        if (game.insurance.includes(null)) return game;
        return natural(game.dealer) ? settle(game) : advance(game);
      default: {
        const hand = game.hands[seat][game.handIndex];
        switch (action.move) {
          case 'hit':
            hand.cards.push(game.deck.pop()!);
            hand.done = value(hand.cards) >= 21;
            break;
          case 'stand':
            hand.done = true;
            break;
          case 'double':
            game.stacks[seat] -= hand.wager;
            hand.wager *= 2;
            hand.cards.push(game.deck.pop()!);
            hand.done = true;
            break;
          case 'split': {
            game.stacks[seat] -= hand.wager;
            const splitAces = hand.cards[0].rank === 14;
            const splitHands = hand.cards.map((card) =>
              newHand([card, game.deck.pop()!], hand.wager, true, splitAces),
            );
            game.hands[seat].splice(game.handIndex, 1, ...splitHands);
            break;
          }
          case 'surrender':
            hand.done = true;
            hand.outcome = 'surrender';
            break;
        }
        return advance(game);
      }
    }
  },
  getResult(state) {
    return { winner: state.winner };
  },
  toPublicState(state, viewerSeat = -1) {
    if (state.type !== 'blackjack') throw new Error('Invalid game state');
    const dealer = state.phase === 'settled' ? state.dealer : state.dealer.slice(0, 1);
    return {
      type: state.type,
      phase: state.phase,
      hands: state.hands.map((group) =>
        group.map((hand) => ({ ...hand, total: value(hand.cards) })),
      ),
      dealer: dealer.length === 1 ? [...dealer, null] : dealer,
      dealerTotal: value(dealer),
      turn: state.turn,
      handIndex: state.handIndex,
      stacks: state.stacks,
      wagers: state.wagers,
      insurance: state.insurance,
      insuranceWon: state.insuranceWon,
      net: state.net,
      actions: playerActions(state, viewerSeat),
      winner: state.winner,
    };
  },
};
