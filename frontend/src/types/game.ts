export type GameType =
  | 'tic-tac-toe'
  | 'memory-match'
  | 'i-call-on'
  | 'rock-paper-scissors'
  | 'draw-and-guess'
  | 'blackjack'
  | 'poker';
export type Seat = number;
export type MemoryLevel = 1 | 2 | 3;
export type ICallOnCategory = 'name' | 'animal' | 'food' | 'place' | 'thing';
export type ICallOnAnswers = Record<ICallOnCategory, string>;
export interface ICallOnState {
  type: 'i-call-on';
  phase: 'LOBBY' | 'ROUND_SETUP' | 'PLAYING' | 'REVIEWING' | 'ROUND_RESULTS' | 'GAME_OVER';
  hostSeat: Seat;
  callerSeat: Seat;
  round: number;
  letter: string | null;
  usedLetters: string[];
  durationSeconds: number;
  endsAt: number | null;
  winner: null;
  totals: number[];
  roundPoints: Record<number, Record<ICallOnCategory, number>>;
  myAnswers: ICallOnAnswers;
  reviewTarget: { seat: Seat; answers: ICallOnAnswers } | null;
  myDecisions: Partial<Record<ICallOnCategory, boolean>>;
}
export interface TicTacToeState {
  type: 'tic-tac-toe';
  board: Array<'X' | 'O' | null>;
  turn: Seat;
  winner: Seat | 'draw' | null;
  winningLine: number[];
}
export interface MemoryMatchState {
  type: 'memory-match';
  level?: MemoryLevel;
  pendingMismatch: boolean;
  cards: Array<string | null>;
  revealed: number[];
  matchedBy: Array<Seat | null>;
  turn: Seat;
  winner: Seat | 'draw' | null;
  pairScores: [number, number];
}
export type RpsChoice = 'rock' | 'paper' | 'scissors';
export interface RockPaperScissorsState {
  type: 'rock-paper-scissors';
  round: number;
  previous: { choices: Array<RpsChoice | null>; winner: Seat | 'draw' } | null;
  choices: Array<RpsChoice | null>;
  winner: Seat | 'draw' | null;
}
export interface DrawStroke {
  x: number;
  y: number;
  toX: number;
  toY: number;
}
export interface DrawAndGuessState {
  type: 'draw-and-guess';
  artistSeat: Seat;
  prompt: string | null;
  category: string;
  strokes: DrawStroke[];
  endsAt: number | null;
  winner: Seat | 'draw' | null;
  wordLength: number;
}
export type Card = { rank: number; suit: 'hearts' | 'diamonds' | 'clubs' | 'spades' };
export type TableAction =
  | 'wager'
  | 'hit'
  | 'stand'
  | 'split'
  | 'double'
  | 'surrender'
  | 'insurance'
  | 'decline'
  | 'check'
  | 'bet'
  | 'raise'
  | 'call'
  | 'fold';
export type BlackjackOutcome = 'blackjack' | 'win' | 'push' | 'loss' | 'bust' | 'surrender';
export interface BlackjackHand {
  cards: Card[];
  wager: number;
  split: boolean;
  done: boolean;
  outcome: BlackjackOutcome | null;
}
export interface BlackjackTable {
  type: 'blackjack';
  phase: 'betting' | 'insurance' | 'playing' | 'settled';
  hands: Array<Array<BlackjackHand & { total: number }>>;
  dealer: Array<Card | null>;
  dealerTotal: number;
  turn: Seat;
  handIndex: number;
  stacks: number[];
  wagers: number[];
  insurance: Array<number | null>;
  insuranceWon: boolean;
  net: number[];
  actions: TableAction[];
  winner: Seat | 'draw' | null;
}
export interface PokerTable {
  type: 'poker';
  hands: Array<Array<Card | null>>;
  board: Card[];
  street: number;
  turn: Seat;
  button: Seat;
  streetBets: number[];
  toCall: number;
  minBetTo: number;
  maxBetTo: number;
  pot: number;
  stacks: number[];
  result: string | null;
  winner: Seat | 'draw' | null;
}

export type GameState =
  | TicTacToeState
  | MemoryMatchState
  | ICallOnState
  | RockPaperScissorsState
  | DrawAndGuessState
  | BlackjackTable
  | PokerTable;
export type GameAction =
  | { type: 'place'; index: number }
  | { type: 'flip'; index: number }
  | { type: 'choose-rps'; choice: RpsChoice; round: number }
  | { type: 'draw-strokes'; strokes: DrawStroke[]; round: number }
  | { type: 'table-action'; move: TableAction; amount?: number }
  | { type: 'guess'; guess: string };
export type ICallOnAction =
  | { type: 'start-game' }
  | { type: 'start-round'; letter: string; durationSeconds: number }
  | { type: 'update-answers'; answers: ICallOnAnswers }
  | { type: 'hands-up' }
  | { type: 'review'; category: ICallOnCategory; correct: boolean }
  | { type: 'next-round' }
  | { type: 'end-game' }
  | { type: 'play-again' };
export interface PublicPlayer {
  id: string;
  nickname: string;
  avatar: string;
  seat: Seat;
  connected: boolean;
  rematchRequested: boolean;
}
export interface PublicRoom {
  code: string;
  gameType: GameType;
  game: GameState;
  status: 'waiting' | 'playing' | 'finished';
  players: PublicPlayer[];
  scores: { wins: number[]; draws: number };
}

export const gameCatalog: Record<GameType, { name: string; description: string; icon: string }> = {
  'tic-tac-toe': { name: 'Tic-Tac-Toe', description: 'Claim three spaces in a row.', icon: '✕○' },
  'memory-match': {
    name: 'Memory Match',
    description: 'Find the most matching pairs.',
    icon: '🃏',
  },
  'i-call-on': { name: 'I Call On', description: 'Race through five categories.', icon: '📣' },
  'rock-paper-scissors': {
    name: 'Rock Paper Scissors',
    description: 'Choose in secret. Reveal together.',
    icon: '✊',
  },
  blackjack: {
    name: 'Blackjack',
    description: 'Play against a shared dealer in a two-player room.',
    icon: '21',
  },
  poker: {
    name: 'Texas Hold’em',
    description: 'Heads-up no-limit poker with play chips.',
    icon: '♠',
  },
  'draw-and-guess': {
    name: 'Draw & Guess',
    description: 'Draw the secret prompt before time runs out.',
    icon: '🎨',
  },
};
