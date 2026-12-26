import { getTabSessionToken } from './tabSession';
import type { LocalWorldState, WorldSnapshot } from './world';

export class WorldSocket {
  open = false;
  private socket: WebSocket | null = null;
  private closed = false;
  private readonly raid: boolean;
  private retryAt = 0;
  private readonly onSnapshot: (snapshot: WorldSnapshot) => void;

  constructor(onSnapshot: (snapshot: WorldSnapshot) => void, raid = false) {
    this.raid = raid;
    this.onSnapshot = onSnapshot;
  }

  connect(): void {
    if (this.closed || this.socket || performance.now() < this.retryAt) return;
    const token = getTabSessionToken();
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams();
    if (token) params.set('session', token);
    if (this.raid) params.set('arena','thunderfang');
    const query = params.size ? '?' + params.toString() : '';
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/world/ws${query}`);
    this.socket = socket;
    socket.addEventListener('open', () => {
      if (this.socket === socket) this.open = true;
    });
    socket.addEventListener('message', (event) => {
      if(this.socket!==socket || this.closed) return;
      try {
        const payload = JSON.parse(String(event.data)) as WorldSnapshot & { type?: string };
        if (payload.type === 'snapshot') this.onSnapshot(payload);
      } catch {
        // Broken frames are ignored; the next snapshot restores the hall.
      }
    });
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.open = false;
      if(this.raid) this.retryAt = performance.now()+2000;
      this.socket = null;
    });
  }

  sendState(state: LocalWorldState): boolean {
    if (!this.open || !this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify({ type: 'state', ...state }));
    return true;
  }

  close(): void {
    this.closed = true;
    this.open = false;
    this.socket?.close();
    this.socket = null;
  }
}
