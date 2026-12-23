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
  onNeedRejoin?: () => Promise<boolean>;
  onWakeUp?: () => void;
}

interface PendingWsAck {
  resolve: (result: RoomActionResult) => void;
  timer: number;
}

function createWorkerInterval(intervalMs: number, onTick: () => void): () => void {
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const code = `const id = setInterval(() => postMessage('tick'), ${intervalMs}); self.onmessage = () => clearInterval(id);`;
      const blob = new Blob([code], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      worker.onmessage = () => onTick();
      return () => {
        try {
          worker.postMessage('stop');
          worker.terminate();
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      };
    } catch {
      // Fallback to window interval
    }
  }
  const timer = window.setInterval(onTick, intervalMs);
  return () => window.clearInterval(timer);
}

export class RoomTransport {
  private roomId: string;
  private clientId: string;
  private cb: TransportCallbacks;

  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private pollTimer: number | null = null;
  private stopHeartbeatTimer: (() => void) | null = null;
  private reconnectTimer: number | null = null;
  private pongTimeout: number | null = null;
  private pendingAcks = new Map<string, PendingWsAck>();
  private destroyed = false;

  private wsAttempts = 0;
  private lastSeq = 0;
  private lastRoomCreatedAt = 0;
  private lastTs = 0;
  private seenEvents = new Set<string>();
  private status: ConnectionStatus = 'connecting';
  private rejoinInFlight: Promise<boolean> | null = null;
  private lifecycleCleanup: (() => void) | null = null;

  constructor(roomId: string, clientId: string, cb: TransportCallbacks) {
    this.roomId = roomId;
    this.clientId = clientId;
    this.cb = cb;

    this.setupBroadcastChannel();
    this.connectWebSocket();
    this.startHeartbeat();
    this.setupLifecycleListeners();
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

  private acceptSnapshot(room: RoomSnapshot): boolean {
    // Detect fresh/recycled server instance where room.createdAt changed or seq reset while missing client
    const epochChanged = this.lastRoomCreatedAt > 0 && room.createdAt !== this.lastRoomCreatedAt;
    const seqResetMissingMe =
      room.seq < this.lastSeq && !room.participants[this.clientId] && room.ownerId === null;

    if (epochChanged || seqResetMissingMe) {
      this.lastRoomCreatedAt = room.createdAt;
      this.lastSeq = room.seq;
      if (!room.participants[this.clientId] && this.cb.onNeedRejoin) {
        void this.requestAutoRejoin();
        return false; // Don't flash blank ghost room while silently restoring state
      }
      this.cb.onSnapshot(room);
      return true;
    }

    if (room.seq >= this.lastSeq) {
      this.lastSeq = room.seq;
      if (this.lastRoomCreatedAt === 0) this.lastRoomCreatedAt = room.createdAt;
      this.cb.onSnapshot(room);
      if (this.lastSeq > 1 && !room.participants[this.clientId] && this.cb.onNeedRejoin) {
        void this.requestAutoRejoin();
      }
      return true;
    }
    return false;
  }

  private requestAutoRejoin(): Promise<boolean> {
    if (this.destroyed || !this.cb.onNeedRejoin) return Promise.resolve(false);
    if (!this.rejoinInFlight) {
      this.rejoinInFlight = this.cb.onNeedRejoin().finally(() => {
        this.rejoinInFlight = null;
      });
    }
    return this.rejoinInFlight;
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

  private setupLifecycleListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const handleWake = () => {
      if (this.destroyed) return;
      if (document.visibilityState === 'hidden') return;
      this.cb.onWakeUp?.();
      this.probeOrReconnect();
      void this.sendAction({ type: 'heartbeat' }, true);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleWake();
      }
    };
    const onOnline = () => handleWake();
    const onPageShow = () => handleWake();
    const onResume = () => handleWake();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('resume', onResume);

    this.lifecycleCleanup = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('resume', onResume);
    };
  }

  private probeOrReconnect(): void {
    if (this.destroyed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ kind: 'ping' }));
        this.ws.send(JSON.stringify({ kind: 'sync' }));
        if (this.pongTimeout !== null) window.clearTimeout(this.pongTimeout);
        this.pongTimeout = window.setTimeout(() => {
          this.pongTimeout = null;
          // Socket is half-open (common after mobile screen lock); force clean reconnect
          if (this.ws) {
            try {
              this.ws.close();
            } catch {
              // Ignore
            }
          }
        }, 2800);
      } catch {
        this.connectWebSocket();
      }
    } else if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.wsAttempts = 0;
      this.startPolling();
      this.connectWebSocket();
    }
  }

  private handleIncomingEvent(ev: ServerEvent, fromServer = true): void {
    if (ev.type === 'action_ack') {
      const pending = this.pendingAcks.get(ev.requestId);
      if (pending) {
        window.clearTimeout(pending.timer);
        this.pendingAcks.delete(ev.requestId);
        pending.resolve(ev.result);
      }
      return;
    }

    if (ev.eventId && !this.markSeen(ev.eventId)) return;

    if (ev.type === 'snapshot') {
      const accepted = this.acceptSnapshot(ev.room);
      if (accepted && fromServer && this.bc) {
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

  private clearPendingAcks(reason: string): void {
    for (const [id, pending] of this.pendingAcks.entries()) {
      window.clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: reason });
      this.pendingAcks.delete(id);
    }
  }

  private connectWebSocket(): void {
    if (this.destroyed || typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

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
        // Refresh participant state immediately on WS open/reconnect
        if (this.lastRoomCreatedAt > 0) {
          void this.sendAction({ type: 'heartbeat' }, true);
        }
      };

      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(String(msg.data)) as ServerEvent | { type: 'pong'; ts: number };
          if (data.type === 'pong') {
            if (this.pongTimeout !== null) {
              window.clearTimeout(this.pongTimeout);
              this.pongTimeout = null;
            }
            return;
          }
          this.handleIncomingEvent(data, true);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        window.clearTimeout(openTimeout);
        if (this.pongTimeout !== null) {
          window.clearTimeout(this.pongTimeout);
          this.pongTimeout = null;
        }
        if (this.destroyed) return;
        this.ws = null;
        this.clearPendingAcks('Socket closed');
        this.wsAttempts += 1;
        this.startPolling();
        if (this.wsAttempts <= 3) {
          this.setStatus('reconnecting');
          const delay = Math.min(15000, 1600 * this.wsAttempts);
          this.reconnectTimer = window.setTimeout(() => this.connectWebSocket(), delay);
        } else {
          this.setStatus('polling');
          this.reconnectTimer = window.setTimeout(() => this.connectWebSocket(), 25000);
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
          this.acceptSnapshot(data.room);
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
    this.pollTimer = window.setInterval(poll, 1600);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private startHeartbeat(): void {
    // Use an inline Web Worker timer so mobile background tabs keep heartbeats alive
    this.stopHeartbeatTimer = createWorkerInterval(14000, () => {
      if (this.destroyed) return;
      if (this.ws?.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ kind: 'ping' }));
        } catch {
          // Handled by heartbeat action below
        }
      }
      void this.sendAction({ type: 'heartbeat' }, true);
    });
  }

  private sendActionOverWs(payload: RoomActionPayload): Promise<RoomActionResult | null> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.resolve(null);
    }
    const requestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        this.pendingAcks.delete(requestId);
        resolve(null); // Fall back to HTTP if WS ack timed out
      }, 2800);
      this.pendingAcks.set(requestId, { resolve, timer });
      try {
        this.ws!.send(JSON.stringify({ kind: 'action', requestId, payload }));
      } catch {
        window.clearTimeout(timer);
        this.pendingAcks.delete(requestId);
        resolve(null);
      }
    });
  }

  async sendAction(
    action: RoomActionPayload['action'],
    silent = false,
    extra?: { passcode?: string; actorName?: string; actorAvatarId?: string; actorVipLevel?: number },
    isRetryAfterRejoin = false,
  ): Promise<RoomActionResult> {
    const payload: RoomActionPayload = {
      roomId: this.roomId,
      actorId: this.clientId,
      action,
      ...extra,
    };

    try {
      let data: RoomActionResult | null = null;
      // Pin actions to the same instance as our live WebSocket whenever connected
      if (action.type !== 'leave_room' && this.ws?.readyState === WebSocket.OPEN) {
        data = await this.sendActionOverWs(payload);
      }

      if (!data) {
        const res = await fetch(`/api/room/${encodeURIComponent(this.roomId)}/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        data = (await res.json()) as RoomActionResult;
      }

      // Transparent auto-rejoin + single retry if server lost user/room state (cold start or container switch)
      if (
        !data.ok &&
        data.code === 'NOT_IN_ROOM' &&
        !isRetryAfterRejoin &&
        action.type !== 'join_room' &&
        action.type !== 'leave_room' &&
        this.cb.onNeedRejoin
      ) {
        const rejoined = await this.requestAutoRejoin();
        if (rejoined) {
          if (action.type === 'heartbeat') {
            return { ok: true, room: data.room };
          }
          return await this.sendAction(action, silent, extra, true);
        }
      }

      if (data.room) {
        const accepted = this.acceptSnapshot(data.room);
        if (accepted && this.bc) {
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
      if (!data.ok && !silent && data.code !== 'NOT_IN_ROOM') {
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
      try {
        this.ws.send(JSON.stringify({ kind: 'signal', roomId: this.roomId, signal: full }));
        return;
      } catch {
        // Fallback to HTTP below
      }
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
    this.stopHeartbeatTimer?.();
    this.stopHeartbeatTimer = null;
    this.lifecycleCleanup?.();
    this.lifecycleCleanup = null;
    this.clearPendingAcks('Transport destroyed');
    if (this.pongTimeout !== null) {
      window.clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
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
