import type { DrawAndGuessState, DrawStroke, GameAction, GameState, Seat } from '../types/game.js';
import type { GameAdapter, GameResult } from './types.js';
import { shuffled } from './cards.js';

const categories = {
  Animals: [
    'elephant',
    'octopus',
    'penguin',
    'giraffe',
    'snail',
    'butterfly',
    'shark',
    'crab',
    'owl',
    'turtle',
    'kangaroo',
    'crocodile',
  ],
  Food: [
    'popcorn',
    'pizza',
    'watermelon',
    'cupcake',
    'pretzel',
    'taco',
    'pineapple',
    'sandwich',
    'banana',
    'ice cream cone',
    'fried egg',
    'birthday cake',
  ],
  Objects: [
    'guitar',
    'umbrella',
    'backpack',
    'hourglass',
    'telescope',
    'scissors',
    'flashlight',
    'watering can',
    'key',
    'ladder',
    'toothbrush',
    'alarm clock',
  ],
  Places: [
    'lighthouse',
    'castle',
    'treehouse',
    'windmill',
    'barn',
    'igloo',
    'bridge',
    'campground',
    'pyramid',
    'beach',
    'playground',
    'skate park',
  ],
  Transport: [
    'bicycle',
    'sailboat',
    'rocket',
    'helicopter',
    'train',
    'school bus',
    'hot air balloon',
    'submarine',
    'skateboard',
    'tractor',
    'canoe',
    'fire truck',
  ],
  Nature: [
    'volcano',
    'rainbow',
    'cactus',
    'waterfall',
    'tornado',
    'snowflake',
    'mushroom',
    'pine tree',
    'sunflower',
    'lightning',
    'palm tree',
    'mountain',
  ],
  People: [
    'astronaut',
    'chef',
    'pirate',
    'firefighter',
    'ballet dancer',
    'magician',
    'mermaid',
    'clown',
    'cowboy',
    'knight',
    'robot',
    'snowman',
  ],
  Activities: [
    'fishing',
    'kite flying',
    'jump rope',
    'skiing',
    'surfing',
    'bowling',
    'archery',
    'juggling',
    'soccer',
    'basketball',
    'gardening',
    'camping',
  ],
};

const prompts = Object.entries(categories).flatMap(([category, words]) =>
  words.map((prompt) => ({ prompt, category })),
);
const indexes = prompts.map((_, index) => index);

function requireState(state: GameState): DrawAndGuessState {
  if (state.type !== 'draw-and-guess') throw new Error('Invalid game state');
  return state;
}

export function nextDrawing(artistSeat: Seat, previous?: DrawAndGuessState): DrawAndGuessState {
  const pool = previous?.remainingPrompts ?? [];
  const fresh = pool.length ? pool : shuffled(indexes);
  if (!pool.length && fresh[0] === previous?.promptIndex)
    [fresh[0], fresh[1]] = [fresh[1], fresh[0]];
  const [promptIndex, ...remainingPrompts] = fresh;
  return {
    type: 'draw-and-guess',
    artistSeat,
    ...prompts[promptIndex],
    promptIndex,
    remainingPrompts,
    strokes: [],
    endsAt: null,
    winner: null,
  };
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function validStroke(stroke: DrawStroke): boolean {
  return (
    Boolean(stroke) &&
    [stroke.x, stroke.y, stroke.toX, stroke.toY].every(
      (value) => Number.isFinite(value) && value >= 0 && value <= 1,
    )
  );
}

export const drawAndGuess: GameAdapter = {
  type: 'draw-and-guess',
  minPlayers: 2,
  maxPlayers: 2,
  createInitialState(startingSeat = 0) {
    return nextDrawing(startingSeat);
  },
  applyAction(state: GameState, seat: Seat, action: GameAction) {
    const game = requireState(state);
    if (game.winner !== null) throw new Error('Round is over');
    if (action.type === 'expire-draw-round' && seat === -1)
      return { ...game, endsAt: null, winner: 'draw' };
    if (action.type === 'draw-stroke' || action.type === 'draw-strokes') {
      if (seat !== game.artistSeat) throw new Error('Only the artist can draw');
      if (action.type === 'draw-strokes' && game.endsAt !== action.round)
        throw new Error('This drawing round has ended');
      const strokes = action.type === 'draw-stroke' ? [action.stroke] : action.strokes;
      if (
        !Array.isArray(strokes) ||
        strokes.length === 0 ||
        strokes.length > 64 ||
        !strokes.every(validStroke)
      )
        throw new Error('Invalid strokes');
      if (game.strokes.length + strokes.length > 12_000) throw new Error('Drawing is full');

      return {
        ...game,
        strokes: [...game.strokes, ...strokes.map(({ x, y, toX, toY }) => ({ x, y, toX, toY }))],
      };
    }
    if (action.type === 'guess') {
      if (seat === game.artistSeat) throw new Error('The artist cannot guess');
      if (normalize(action.guess) !== normalize(game.prompt))
        throw new Error('Not quite — keep guessing');
      return { ...game, endsAt: null, winner: seat };
    }
    throw new Error('Invalid action');
  },
  getResult(state: GameState): GameResult {
    return { winner: requireState(state).winner };
  },
  toPublicState(state: GameState, viewerSeat?: Seat) {
    const { prompt, type, category, artistSeat, strokes, endsAt, winner } = requireState(state);
    return {
      type,
      category,
      artistSeat,
      strokes,
      endsAt,
      winner,
      prompt: viewerSeat === artistSeat || winner !== null ? prompt : null,
      wordLength: prompt.replaceAll(' ', '').length,
    };
  },
};
