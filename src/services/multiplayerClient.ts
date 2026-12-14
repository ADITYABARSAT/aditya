import { Difficulty, OutfitId, SquadInvite, SquadState, WeaponId } from '../game/types';

export interface RemotePlayerStatePayload {
  uid: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vx: number;
  vy: number;
  vz: number;
  hp: number;
  armor: number;
  alive: boolean;
  isSprinting: boolean;
  muzzleFlash: boolean;
  weaponId: WeaponId;
}

export interface RemoteBotBatchItem {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  armor: number;
  alive: boolean;
  isSprinting: boolean;
}

export interface MatchStartPayload {
  matchId: string;
  seed: number;
  difficulty: Difficulty;
  squad: SquadState;
}

export interface MultiplayerEvents {
  onOnlineUids?: (uids: string[]) => void;
  onSquadUpdate?: (squad: SquadState) => void;
  onSquadInvite?: (invite: SquadInvite) => void;
  onMatchStarted?: (payload: MatchStartPayload) => void;
  onRemotePlayerState?: (state: RemotePlayerStatePayload) => void;
  onRemoteBotSync?: (bots: RemoteBotBatchItem[]) => void;
  onRemoteCrateOpen?: (crateId: number) => void;
  onRemoteHit?: (payload: { targetId: number; damage: number; attackerUid: string; weaponName: string; isHeadshot: boolean }) => void;
  onErrorToast?: (msg: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerEvents = {};
  private reconnectTimer: number | null = null;
  private closedByUser = false;
  private identity: {
    uid: string;
    callsign: string;
    friendCode: string;
    outfitId: OutfitId;
  } | null = null;

  public setEvents(events: MultiplayerEvents): void {
    this.events = events;
  }

  public connect(identity: {
    uid: string;
    callsign: string;
    friendCode: string;
    outfitId: OutfitId;
  }): void {
    this.identity = identity;
    this.closedByUser = false;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.send('register', identity);
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.identity) {
        this.send('register', this.identity);
      }
    };

    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type: string; payload?: any };
        switch (msg.type) {
          case 'presence:list':
            this.events.onOnlineUids?.(msg.payload?.uids || []);
            break;
          case 'squad:update':
            if (msg.payload) this.events.onSquadUpdate?.(msg.payload as SquadState);
            break;
          case 'squad:invited':
            if (msg.payload) this.events.onSquadInvite?.(msg.payload as SquadInvite);
            break;
          case 'match:started':
            if (msg.payload) this.events.onMatchStarted?.(msg.payload as MatchStartPayload);
            break;
          case 'match:player_state':
            if (msg.payload) this.events.onRemotePlayerState?.(msg.payload as RemotePlayerStatePayload);
            break;
          case 'match:bot_sync':
            if (msg.payload?.bots) this.events.onRemoteBotSync?.(msg.payload.bots as RemoteBotBatchItem[]);
            break;
          case 'match:crate_open':
            if (typeof msg.payload?.crateId === 'number') this.events.onRemoteCrateOpen?.(msg.payload.crateId);
            break;
          case 'match:damage':
            if (msg.payload) this.events.onRemoteHit?.(msg.payload);
            break;
          case 'error':
            if (msg.payload?.message) this.events.onErrorToast?.(msg.payload.message);
            break;
        }
      } catch {
        // Ignore malformed packets
      }
    };

    socket.onclose = () => {
      this.ws = null;
      if (!this.closedByUser && this.identity) {
        this.reconnectTimer = window.setTimeout(() => {
          if (this.identity && !this.closedByUser) {
            this.connect(this.identity);
          }
        }, 1800);
      }
    };
  }

  public disconnect(): void {
    this.closedByUser = true;
    this.identity = null;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  public updateOutfit(outfitId: OutfitId): void {
    if (this.identity) this.identity.outfitId = outfitId;
    this.send('squad:outfit', { outfitId });
  }

  public inviteFriend(targetUid: string): void {
    this.send('squad:invite', { targetUid });
  }

  public joinSquadByCode(code: string): void {
    this.send('squad:join', { code: code.trim().toUpperCase() });
  }

  public leaveSquad(): void {
    this.send('squad:leave', {});
  }

  public setSquadSettings(difficulty: Difficulty, fillAiAllies: boolean): void {
    this.send('squad:settings', { difficulty, fillAiAllies });
  }

  public startSquadMatch(difficulty: Difficulty, fillAiAllies: boolean): void {
    this.send('match:start', { difficulty, fillAiAllies });
  }

  public sendPlayerState(state: RemotePlayerStatePayload): void {
    this.send('match:player_state', state);
  }

  public sendBotSync(bots: RemoteBotBatchItem[]): void {
    this.send('match:bot_sync', { bots });
  }

  public sendCrateOpen(crateId: number): void {
    this.send('match:crate_open', { crateId });
  }

  public sendCombatDamage(payload: {
    targetId: number;
    damage: number;
    attackerUid: string;
    weaponName: string;
    isHeadshot: boolean;
  }): void {
    this.send('match:damage', payload);
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  private send(type: string, payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }
}

export const multiplayerClient = new MultiplayerClient();
