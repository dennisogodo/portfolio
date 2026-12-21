import { ayo } from './ayo';
import { chess } from './chess';
import { ludo } from './ludo';
import { monopoly } from './monopoly';
import { scrabble } from './scrabble';
import type { Engine, GameId } from './types';
import { whot } from './whot';

export * from './types';
export * from './ayo';
export * from './chess';
export * from './ludo';
export * from './monopoly';
export * from './monopoly-data';
export * from './scrabble';
export * from './whot';
export { RULES } from './rules';

export const ENGINES: Record<GameId, Engine> = { scrabble, chess, monopoly, whot, ludo, ayo };
