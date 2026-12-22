import type { GameId } from '@boardman/engine';

export interface Me {
  id: string; email: string; country: string; username: string; playerId: string; bio: string; avatarVersion: number; verified: boolean; kycStatus: string; status: string;
  favouriteGames: GameId[]; showOnline: boolean; allowInvites: 'everyone' | 'friends' | 'nobody'; nearbyVisible: boolean;
  available: number; locked: number; unread: number; invitations: number; stats: Stat[]; badges: string[];
  currentRoom: { id: string; game: GameId; status: string } | null; stakingBlock: string | null; minStake: number; maxStake: number; commissionBps: number; announcement: string;
}
export interface Stat { game: GameId; rating: number; wins: number; losses: number; draws: number; best_streak: number }
export interface GameInfo { id: GameId; name: string; tagline: string; minPlayers: number; maxPlayers: number; turnSeconds: number; matchSeconds: number | null; minStake: number; maxStake: number; live: number; rules: { heading: string; text: string }[] }
export interface RoomCard {
  id: string; code: string; game: GameId; gameName: string; visibility: string; seats: number; stake: number; prize: number; status: string; host: string; hostId: string; avatarVersion: number;
  filled: number; watching: number; players: string[]; allowSpectators: boolean; invitationId?: string; from?: string; winners?: string[]; draw?: boolean; reason?: string; endedAt?: string;
}
export interface PlayerCard { userId: string; username: string; playerId: string; avatarVersion: number; online: boolean; friendship: 'pending' | 'accepted' | null; requestedByMe?: boolean; distance?: string }
export interface Session {
  version: number; status: string; seat: number | null; eliminated: boolean; actors: number[]; turnStartedAt: string; deadline: string | null; clock: 'turn' | 'match';
  players: { seat: number; userId: string; clockMs: number | null; eliminated: boolean; disconnectedAt: string | null; missed: number }[];
  scores: number[]; view: any; result: { winners: string[]; draw: boolean; reason: string; scores: number[] } | null;
}
export interface Room {
  id: string; code: string | null; game: GameId; gameName: string; hostId: string; visibility: string; seats: number; status: string; stake: number; pool: number; prize: number; commissionBps: number;
  allowSpectators: boolean; startsAt: string | null; expiresAt: string; closeReason: string | null; rematchRoom: string | null; watching: number; serverTime: number;
  players: { seat: number; userId: string; username: string; avatarVersion: number; rating: number; ready: boolean; online: boolean }[];
  invitations: { userId: string; username: string; status: string }[]; messages: { id: number; userId: string; username: string; body: string; at: string }[]; session: Session | null;
}
export interface Boardcoin {
  today: number | null; streak: number; next: number; resetsIn: number; week: number[];
  era: { number: number; base: number; next: number; earned: number; size: number };
  pulse: { held: number; earnedToday: number; playersToday: number; gamesToday: number };
  rank: { name: string; earned: number; from: number; next: string | null; at: number | null };
  teaser: { title: string; text: string; listed: boolean } | null;
}
