import type {
  ConnectionStatus,
  RoomActionPayload,
  RoomActionResult,
  RoomSnapshot,
  ServerEvent,
  WebRTCSignalPayload,
} from '../types';

export interface TransportCallbacks {
  onStatus: (status: ConnectionStatus) => void;
  onEvent: (event: ServerEvent) => void;
  onSnapshot: (room: RoomSnapshot) => void;
}

export class RoomTransport {
  private roomId: string;
  private clientId: string;
  private cb: TransportCallbacks;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private pollTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private destroyed = false;

  private wsAttempts = 0;
  private lastSeq = 0;
  private lastTs = 0;
  private seenEvents = new Set<string>();
  private status: ConnectionStatus = 'connecting';

  constructor(roomId: string, clientId: string, cb: TransportCallbacks) {
    this.roomId = roomId;
    this.clientId = clientId;
    this.cb = cb;

    this.setupBroadcastChannel();
    this.connectWebSocket();
    this.startHeartbeat();
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.cb.onStatus(next);
    }
  }

  private markSeen(eventId?: string): boolean {
    if (!eventId) return true;
    if (this.seenEvents.has(eventId)) return false;
    this.seenEvents.add(eventId);
    if (this.seenEvents.size > 400) {
      const first = this.seenEvents.values().next().value;
      if (first) this.seenEvents.delete(first);
    }
    return true;
  }

  private setupBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(`zibbi-room-${this.roomId}`);
      this.bc.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as ServerEvent;
        if (!msg || typeof msg !== 'object') return;
        this.handleIncomingEvent(msg, false);
      };
    } catch {
      this.bc = null;
    }
  }

  private handleIncomingEvent(ev: ServerEvent, fromServer = true): void {
    if (ev.eventId && !this.markSeen(ev.eventId)) return;

    if (ev.type === 'snapshot') {
      if (ev.room.seq >= this.lastSeq) {
        this.lastSeq = ev.room.seq;
        this.cb.onSnapshot(ev.room);
      }
      if (fromServer && this.bc) {
        this.bc.postMessage(ev);
      }
      return;
    }

    if (ev.type === 'signal') {
      if (ev.signal.toId !== this.clientId) return;
    }

    this.cb.onEvent(ev);
    if (fromServer && this.bc && ev.type !== 'error') {
      this.bc.postMessage(ev);
    }
  }

  private connectWebSocket(): void {
    if (this.destroyed || typeof window === 'undefined') return;

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/api/ws?roomId=${encodeURIComponent(this.roomId)}&clientId=${encodeURIComponent(this.clientId)}`;
      const ws = new WebSocket(url);
      this.ws = ws;

      const openTimeout = window.setTimeout(() => {
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      }, 4500);

      ws.onopen = () => {
        window.clearTimeout(openTimeout);
        this.wsAttempts = 0;
        this.lastTs = Date.now();
        this.stopPolling();
        this.setStatus('ws');
      };

      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(String(msg.data)) as ServerEvent | { type: 'pong'; ts: number };
          if (data.type === 'pong') return;
          this.handleIncomingEvent(data, true);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        window.clearTimeout(openTimeout);
        if (this.destroyed) return;
        this.ws = null;
        this.wsAttempts += 1;
        // Immediately keep room live with HTTP polling fallback
        this.startPolling();
        if (this.wsAttempts <= 3) {
          this.setStatus('reconnecting');
          const delay = Math.min(15000, 1800 * this.wsAttempts);
          this.reconnectTimer = window.setTimeout(() => this.connectWebSocket(), delay);
        } else {
          this.setStatus('polling');
          // Retry WS gently every 30s in background
          this.reconnectTimer = window.setTimeout(() => this.connectWebSocket(), 30000);
        }
      };

      ws.onerror = () => {
        // onclose handles fallback
      };
    } catch {
      this.startPolling();
      this.setStatus('polling');
    }
  }

  private startPolling(): void {
    if (this.pollTimer !== null || this.destroyed) return;
    const poll = async () => {
      if (this.destroyed) return;
      try {
        const res = await fetch(
          `/api/room/${encodeURIComponent(this.roomId)}/sync?clientId=${encodeURIComponent(this.clientId)}&since=${this.lastSeq}&sinceTs=${this.lastTs}`,
          { cache: 'no-store' },
        );
        if (!res.ok) throw new Error('sync failed');
        const data = (await res.json()) as {
          ok: boolean;
          serverTs: number;
          room: RoomSnapshot;
          events: ServerEvent[];
        };
        if (data.ok) {
          if (this.status === 'reconnecting' || this.status === 'connecting') {
            this.setStatus('polling');
          }
          if (data.room.seq >= this.lastSeq) {
            this.lastSeq = data.room.seq;
            this.cb.onSnapshot(data.room);
          }
          for (const ev of data.events) {
            this.handleIncomingEvent(ev, false);
          }
          this.lastTs = data.serverTs || Date.now();
        }
      } catch {
        this.setStatus('reconnecting');
      }
    };
    void poll();
    this.pollTimer = window.setInterval(poll, 1400);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = window.setInterval(() => {
      if (this.destroyed) return;
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ kind: 'ping' }));
      }
      void this.sendAction({ type: 'heartbeat' }, true);
    }, 14000);
  }

  async sendAction(
    action: RoomActionPayload['action'],
    silent = false,
    extra?: { passcode?: string; actorName?: string; actorAvatarId?: string; actorVipLevel?: number },
  ): Promise<RoomActionResult> {
    const payload: RoomActionPayload = {
      roomId: this.roomId,
      actorId: this.clientId,
      action,
      ...extra,
    };

    try {
      const res = await fetch(`/api/room/${encodeURIComponent(this.roomId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as RoomActionResult;
      if (data.room && data.room.seq >= this.lastSeq) {
        this.lastSeq = data.room.seq;
        this.cb.onSnapshot(data.room);
        if (this.bc) {
          this.bc.postMessage({
            type: 'snapshot',
            eventId: `local_${data.room.seq}_${Date.now()}`,
            seq: data.room.seq,
            room: data.room,
          } satisfies ServerEvent);
        }
      }
      if (data.events) {
        for (const ev of data.events) {
          if (ev.type === 'snapshot') continue;
          this.handleIncomingEvent(ev, true);
        }
      }
      if (!data.ok && !silent) {
        this.cb.onEvent({
          type: 'error',
          eventId: `err_${Date.now()}`,
          code: data.code,
          message: data.error || 'Action failed',
        });
      }
      return data;
    } catch {
      if (!silent) {
        this.setStatus('reconnecting');
      }
      return { ok: false, error: 'Network error — reconnecting...' };
    }
  }

  sendSignal(signal: Omit<WebRTCSignalPayload, 'fromId'>): void {
    const signalId = signal.signalId || `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const full: WebRTCSignalPayload = { ...signal, signalId, fromId: this.clientId };
    // Instant local tab delivery via BroadcastChannel (deduped via signalId on server relay)
    if (this.bc) {
      this.bc.postMessage({
        type: 'signal',
        eventId: signalId,
        roomId: this.roomId,
        signal: full,
      } satisfies ServerEvent);
    }
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ kind: 'signal', roomId: this.roomId, signal: full }));
      return;
    }
    void fetch(`/api/room/${encodeURIComponent(this.roomId)}/signal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signal: full }),
    }).catch(() => {});
  }

  destroy(): void {
    this.destroyed = true;
    this.stopPolling();
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
  }
}
