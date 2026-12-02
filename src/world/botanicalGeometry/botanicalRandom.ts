import { createSeededRandom } from '../seededRandom';

export const seededRand = (seed: number) => createSeededRandom(seed, 0x85ebca6b);
