import { randomInt } from 'node:crypto';
import type { Card } from '../types/game.js';

export function shuffled<T>(values: readonly T[]): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function shuffledCards(): Card[] {
  const suits: Card['suit'][] = ['hearts', 'diamonds', 'clubs', 'spades'];
  return shuffled(
    suits.flatMap((suit) => Array.from({ length: 13 }, (_, index) => ({ suit, rank: index + 2 }))),
  );
}
