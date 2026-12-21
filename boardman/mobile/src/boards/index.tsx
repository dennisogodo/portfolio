import type { GameId } from '@boardman/engine';
import type { ComponentType } from 'react';
import { SEAT } from '@/theme';
import { AyoBoard } from './Ayo';
import { ChessBoard } from './Chess';
import { LudoBoard } from './Ludo';
import { MonopolyBoard } from './Monopoly';
import { ScrabbleBoard } from './Scrabble';
import type { BoardProps } from './types';
import { WhotTable } from './Whot';

export const BOARDS: Record<GameId, ComponentType<BoardProps>> = { chess: ChessBoard, ludo: LudoBoard, whot: WhotTable, scrabble: ScrabbleBoard, monopoly: MonopolyBoard, ayo: AyoBoard };

export const seatColor = (game: GameId, view: any, seat: number) =>
  game === 'ludo' ? SEAT[view.colors[seat]] : game === 'chess' ? ['#FBF7EC', '#5C6B62'][seat] : SEAT[seat];
export const scoreLabel = (game: GameId, n: number) =>
  ({ chess: `${n} material`, ludo: `${n} home`, whot: n === 1 ? 'Last card' : `${n} cards`, scrabble: `${n} points`, monopoly: `Worth ${n.toLocaleString('en-US')}`, ayo: `${n} seeds` })[game];
