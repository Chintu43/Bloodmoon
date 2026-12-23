import { EnemyType, FistId, WeaponId } from '../types/game';

export interface CoopEnemyInit {
  id: string;
  type: EnemyType;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
}

export interface CoopPlayerInit {
  slot: 1 | 2;
  weapon: WeaponId;
  fist: FistId | null;
  hp: number;
  maxHp: number;
}

export type CoopEventHandler = (msg: Record<string, unknown>) => void;

export class CoopClient {
  private ws: WebSocket | null = null;
  public connected = false;
  public roomCode = '';
  public mySlot: 1 | 2 = 1;
  private onEvent: CoopEventHandler;

  constructor(onEvent: CoopEventHandler) {
    this.onEvent = onEvent;
  }

  public getServerUrl(): string {
    const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_MULTIPLAYER_URL;
    if (envUrl) return envUrl;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.hostname || 'localhost';
    return `${proto}//${host}:8080`;
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const url = this.getServerUrl();
      const ws = new WebSocket(url);
      this.ws = ws;

      const timeout = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          ws.close();
          reject(new Error('Connection timed out. Multiplayer server may be offline.'));
        }
      }, 6000);

      ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        resolve();
      };

      ws.onerror = () => {
        clearTimeout(timeout);
        this.connected = false;
        reject(new Error('Unable to connect to multiplayer server.'));
      };

      ws.onclose = () => {
        this.connected = false;
        this.onEvent({ type: 'ws_closed' });
      };

      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (data.type === 'room_created' || data.type === 'room_joined') {
            this.roomCode = String(data.code || '');
            this.mySlot = (data.slot as 1 | 2) || 1;
          }
          this.onEvent(data);
        } catch {
          // ignore malformed messages
        }
      };
    });
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
    this.roomCode = '';
  }
}
