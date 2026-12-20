import type { WebRTCSignalPayload } from '../types';
import { applySinkId, getAudioContext } from './audio-engine';

export interface VoiceProcessingSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  micDeviceId: string;
  outputDeviceId: string;
  voiceVolume: number; // 0-1
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
};

interface AnalyserEntry {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
}

export class WebRTCVoiceEngine {
  private myId: string;
  private sendSignal: (signal: Omit<WebRTCSignalPayload, 'fromId'>) => void;
  private onAutoplayBlocked: () => void;
  private onMicError: (msg: string) => void;
  private onLevels: (levels: Record<string, number>) => void;

  private peers = new Map<string, RTCPeerConnection>();
  private remoteAudios = new Map<string, HTMLAudioElement>();
  private analysers = new Map<string, AnalyserEntry>();
  private localStream: MediaStream | null = null;
  private audioContainer: HTMLDivElement | null = null;
  private rafId: number | null = null;
  private lastLevelEmit = 0;

  private isSeated = false;
  private isMuted = false;
  private settings: VoiceProcessingSettings = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    micDeviceId: '',
    outputDeviceId: '',
    voiceVolume: 0.9,
  };

  constructor(opts: {
    myId: string;
    sendSignal: (signal: Omit<WebRTCSignalPayload, 'fromId'>) => void;
    onAutoplayBlocked: () => void;
    onMicError: (msg: string) => void;
    onLevels: (levels: Record<string, number>) => void;
  }) {
    this.myId = opts.myId;
    this.sendSignal = opts.sendSignal;
    this.onAutoplayBlocked = opts.onAutoplayBlocked;
    this.onMicError = opts.onMicError;
    this.onLevels = opts.onLevels;

    if (typeof document !== 'undefined') {
      const container = document.createElement('div');
      container.id = 'zibbi-rtc-audio-bin';
      container.style.display = 'none';
      document.body.appendChild(container);
      this.audioContainer = container;
    }

    this.startLevelLoop();
  }

  private startLevelLoop(): void {
    const tick = (ts: number) => {
      this.rafId = window.requestAnimationFrame(tick);
      if (ts - this.lastLevelEmit < 75) return; // ~13Hz — smooth rings, gentle CPU
      this.lastLevelEmit = ts;

      const levels: Record<string, number> = {};
      for (const [id, entry] of this.analysers.entries()) {
        if (id === this.myId && (!this.isSeated || this.isMuted)) {
          levels[id] = 0;
          continue;
        }
        entry.analyser.getByteFrequencyData(entry.data);
        let sum = 0;
        const len = Math.min(32, entry.data.length);
        for (let i = 0; i < len; i++) sum += entry.data[i];
        const avg = sum / len / 255;
        levels[id] = Math.min(1, avg * 1.9);
      }
      this.onLevels(levels);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private attachAnalyser(id: string, stream: MediaStream): void {
    this.detachAnalyser(id);
    const ctx = getAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      const data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.analysers.set(id, { source, analyser, data });
    } catch {
      // Ignore analyser attach issues
    }
  }

  private detachAnalyser(id: string): void {
    const entry = this.analysers.get(id);
    if (entry) {
      try {
        entry.source.disconnect();
      } catch {
        // Ignore
      }
      this.analysers.delete(id);
    }
  }

  async updateRoleAndMute(isSeated: boolean, isMuted: boolean): Promise<boolean> {
    const wasSeated = this.isSeated;
    this.isSeated = isSeated;
    this.isMuted = isMuted;

    if (!isSeated) {
      // Strict audio role separation: release mic immediately!
      this.stopLocalStream();
      for (const pc of this.peers.values()) {
        for (const sender of pc.getSenders()) {
          if (sender.track?.kind === 'audio') {
            try {
              await sender.replaceTrack(null);
            } catch {
              // Ignore
            }
          }
        }
      }
      return true;
    }

    // Just seated or need local capture
    if (!wasSeated || !this.localStream) {
      const ok = await this.startLocalStream();
      if (!ok) return false;
    }

    this.applyMuteState();
    // Push local track to all active peers and renegotiate cleanly
    await this.syncLocalTrackToPeers();
    return true;
  }

  private async startLocalStream(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.onMicError('Microphone API unavailable in this browser.');
      return false;
    }
    try {
      this.stopLocalStream();
      const constraints: MediaStreamConstraints = {
        audio: {
          echoCancellation: this.settings.echoCancellation,
          noiseSuppression: this.settings.noiseSuppression,
          autoGainControl: this.settings.autoGainControl,
          ...(this.settings.micDeviceId ? { deviceId: { exact: this.settings.micDeviceId } } : {}),
        },
        video: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.localStream = stream;
      this.applyMuteState();
      this.attachAnalyser(this.myId, stream);
      return true;
    } catch (err) {
      const message =
        err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
          ? 'Microphone permission denied. You are seated in listen-only mode until you grant mic access.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No microphone detected on this device. You can still listen and use chat/soundboard.'
            : 'Could not start microphone capture.';
      this.onMicError(message);
      return false;
    }
  }

  private stopLocalStream(): void {
    this.detachAnalyser(this.myId);
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        t.stop();
      }
      this.localStream = null;
    }
  }

  private applyMuteState(): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = this.isSeated && !this.isMuted;
    }
  }

  async updateSettings(next: Partial<VoiceProcessingSettings>): Promise<void> {
    const micChanged = next.micDeviceId !== undefined && next.micDeviceId !== this.settings.micDeviceId;
    const dspChanged =
      (next.echoCancellation !== undefined && next.echoCancellation !== this.settings.echoCancellation) ||
      (next.noiseSuppression !== undefined && next.noiseSuppression !== this.settings.noiseSuppression) ||
      (next.autoGainControl !== undefined && next.autoGainControl !== this.settings.autoGainControl);

    this.settings = { ...this.settings, ...next };

    // Apply voice volume & output sink immediately to remote audios
    for (const audio of this.remoteAudios.values()) {
      audio.volume = Math.max(0, Math.min(1, this.settings.voiceVolume));
      if (next.outputDeviceId !== undefined) {
        void applySinkId(audio, next.outputDeviceId);
      }
    }

    if (this.isSeated && this.localStream) {
      if (micChanged) {
        await this.startLocalStream();
        await this.syncLocalTrackToPeers();
      } else if (dspChanged) {
        for (const track of this.localStream.getAudioTracks()) {
          try {
            await track.applyConstraints({
              echoCancellation: this.settings.echoCancellation,
              noiseSuppression: this.settings.noiseSuppression,
              autoGainControl: this.settings.autoGainControl,
            });
          } catch {
            // Browser rejected constraint change silently
          }
        }
      }
    }
  }

  private async syncLocalTrackToPeers(): Promise<void> {
    const audioTrack = this.localStream?.getAudioTracks()[0] ?? null;
    for (const [peerId, pc] of this.peers.entries()) {
      const existing = pc.getSenders().find((s) => s.track?.kind === 'audio' || s.track === null);
      if (existing) {
        try {
          await existing.replaceTrack(audioTrack);
        } catch {
          if (audioTrack && this.localStream) pc.addTrack(audioTrack, this.localStream);
        }
      } else if (audioTrack && this.localStream) {
        pc.addTrack(audioTrack, this.localStream);
      }
      // Renegotiate if signaling state is stable
      if (pc.signalingState === 'stable') {
        await this.createAndSendOffer(peerId, pc);
      }
    }
  }

  private ensurePeer(peerId: string): RTCPeerConnection {
    let pc = this.peers.get(peerId);
    if (pc) return pc;

    pc = new RTCPeerConnection(RTC_CONFIG);
    this.peers.set(peerId, pc);

    // Ensure listener can always receive audio from speakers
    pc.addTransceiver('audio', { direction: 'sendrecv' });

    if (this.localStream && this.isSeated) {
      const track = this.localStream.getAudioTracks()[0];
      if (track) {
        const sender = pc.getSenders()[0];
        if (sender) {
          void sender.replaceTrack(track);
        } else {
          pc.addTrack(track, this.localStream);
        }
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal({
          toId: peerId,
          kind: 'ice',
          data: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      this.attachRemoteAudio(peerId, stream);
    };

    pc.onconnectionstatechange = () => {
      if (pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) {
        this.removePeer(peerId);
      }
    };

    return pc;
  }

  private attachRemoteAudio(peerId: string, stream: MediaStream): void {
    this.attachAnalyser(peerId, stream);
    let audio = this.remoteAudios.get(peerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      audio.volume = Math.max(0, Math.min(1, this.settings.voiceVolume));
      if (this.settings.outputDeviceId) {
        void applySinkId(audio, this.settings.outputDeviceId);
      }
      this.audioContainer?.appendChild(audio);
      this.remoteAudios.set(peerId, audio);
    }
    audio.srcObject = stream;
    audio.play().catch(() => {
      this.onAutoplayBlocked();
    });
  }

  private async createAndSendOffer(peerId: string, pc: RTCPeerConnection): Promise<void> {
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.sendSignal({
        toId: peerId,
        kind: 'offer',
        data: offer,
      });
    } catch {
      // Ignore negotiation race
    }
  }

  syncPeers(activeHumanPeerIds: string[]): void {
    const keep = new Set(activeHumanPeerIds.filter((id) => id !== this.myId));
    for (const peerId of Array.from(this.peers.keys())) {
      if (!keep.has(peerId)) {
        this.removePeer(peerId);
      }
    }
    for (const peerId of keep) {
      if (!this.peers.has(peerId)) {
        const pc = this.ensurePeer(peerId);
        // Deterministic initiator prevents offer glare
        if (this.myId > peerId) {
          void this.createAndSendOffer(peerId, pc);
        }
      }
    }
  }

  async handleSignal(signal: WebRTCSignalPayload): Promise<void> {
    if (signal.toId !== this.myId || signal.fromId === this.myId) return;
    const pc = this.ensurePeer(signal.fromId);

    try {
      if (signal.kind === 'offer' && signal.data) {
        const desc = signal.data as RTCSessionDescriptionInit;
        if (pc.signalingState !== 'stable') {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal({
          toId: signal.fromId,
          kind: 'answer',
          data: answer,
        });
      } else if (signal.kind === 'answer' && signal.data) {
        const desc = signal.data as RTCSessionDescriptionInit;
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(desc));
        }
      } else if (signal.kind === 'ice' && signal.data) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.data as RTCIceCandidateInit)).catch(() => {});
      }
    } catch {
      // Gracefully recover on transient glare
    }
  }

  async unlockAllRemoteAudio(): Promise<void> {
    for (const audio of this.remoteAudios.values()) {
      try {
        await audio.play();
      } catch {
        // Still blocked
      }
    }
  }

  removePeer(peerId: string): void {
    const pc = this.peers.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // Ignore
      }
      this.peers.delete(peerId);
    }
    const audio = this.remoteAudios.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.remoteAudios.delete(peerId);
    }
    this.detachAnalyser(peerId);
  }

  destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopLocalStream();
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.audioContainer?.remove();
    this.audioContainer = null;
  }
}
