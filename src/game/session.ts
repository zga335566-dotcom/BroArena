import type { PlayerSession } from './auth';

let current: PlayerSession | null = null;

export function setPlayerSession(session: PlayerSession): void {
  current = session;
}

export function getPlayerSession(): PlayerSession | null {
  return current;
}
