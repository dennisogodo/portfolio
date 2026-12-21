import type { Session } from '@/lib/types';

export interface BoardProps {
  view: any;
  session: Session;
  /** Your seat, or null when watching. */
  seat: number | null;
  /** True when the game is waiting for you. */
  myTurn: boolean;
  names: string[];
  /** Pixel width available to the board. */
  width: number;
  send(move: Record<string, unknown> & { type: string }): Promise<boolean>;
}
