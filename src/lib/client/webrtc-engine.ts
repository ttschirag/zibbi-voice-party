import type { AudioQualityMode, WebRTCSignalPayload } from '../types';
import { applySinkId, getAudioContext, onAudioContextStateChange, resumeAudioContext } from './audio-engine';

export interface VoiceProcessingSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  micDeviceId: string;
  outputDeviceId: string;
  voiceVolume: number; // 0-1
  roomAudioMode: AudioQualityMode;
  autoHqQuality: boolean;
  studioEnhancer: boolean;
}

export interface AudioDiagnostics {
  roomMode: AudioQualityMode;
  effectiveMode: AudioQualityMode;
  autoHq: boolean;
  isAutoUpgraded: boolean;
  isAutoDowngraded: boolean;
  connectedPeers: number;
  totalPeers: number;
  sampleRateHz: number;
  targetBitrateKbps: number;
  liveBitrateKbps: number | null;
  rttMs: number | null;
  packetLossPct: number | null;
  micActive: boolean;
  studioFxActive: boolean;
  networkType: string;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

interface AnalyserEntry {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
}

interface PeerMeta {
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  needsRenegotiation: boolean;
  iceRestarts: number;
  disconnectTimer: number | null;
  lastBytesSent: number;
  lastBytesReceived: number;
  lastStatsTs: number;
}

interface StudioChain {
  source: MediaStreamAudioSourceNode;
  highpass: BiquadFilterNode;
  warmth: BiquadFilterNode;
  presence: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeup: GainNode;
  destination: MediaStreamAudioDestinationNode;
}

function getNetworkEffectiveType(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  const nav = navigator as Navigator & {
    connection?: { effectiveType?: string };
    mozConnection?: { effectiveType?: string };
    webkitConnection?: { effectiveType?: string };
  };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  return conn?.effectiveType || 'unknown';
}

function isNetworkHealthyForHq(rttMs: number | null, packetLossPct: number | null, netType: string): boolean {
  if (netType === 'slow-2g' || netType === '2g') return false;
  if (rttMs !== null && rttMs >= 240) return false;
  if (packetLossPct !== null && packetLossPct >= 5) return false;
  return true;
}

function isNetworkPoorForHq(rttMs: number | null, packetLossPct: number | null, netType: string): boolean {
  if (netType === 'slow-2g') return true;
  if (rttMs !== null && rttMs > 360) return true;
  if (packetLossPct !== null && packetLossPct > 10) return true;
  return false;
}

/**
 * Rewrites Opus fmtp line in SDP so WebRTC actually negotiates
 * 48kHz stereo 128kbps in HQ mode vs 24kHz mono 32kbps DTX in Normal mode.
 */
function tuneOpusSdp(sdp: string, mode: AudioQualityMode): string {
  if (!sdp) return sdp;
  const lines = sdp.split(/\r?\n/);
  let opusPt: string | null = null;
  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000(?:\/(\d+))?/i);
    if (match) {
      opusPt = match[1];
      break;
    }
  }
  if (!opusPt) return sdp;

  const targetParams: Record<string, string> =
    mode === 'hq'
      ? {
          minptime: '10',
          useinbandfec: '1',
          usedtx: '0',
          stereo: '1',
          'sprop-stereo': '1',
          maxaveragebitrate: '128000',
          maxplaybackrate: '48000',
          cbr: '0',
        }
      : {
          minptime: '20',
          useinbandfec: '1',
          usedtx: '1',
          stereo: '0',
          'sprop-stereo': '0',
          maxaveragebitrate: '32000',
          maxplaybackrate: '24000',
          cbr: '0',
        };

  const fmtpPrefix = `a=fmtp:${opusPt} `;
  let foundFmtp = false;

  const out = lines.map((line) => {
    if (!line.startsWith(fmtpPrefix)) return line;
    foundFmtp = true;
    const rawParams = line.slice(fmtpPrefix.length).trim();
    const map = new Map<string, string>();
    for (const part of rawParams.split(';')) {
      const kv = part.trim();
      if (!kv) continue;
      const eq = kv.indexOf('=');
      if (eq > 0) {
        map.set(kv.slice(0, eq).trim().toLowerCase(), kv.slice(eq + 1).trim());
      }
    }
    for (const [k, v] of Object.entries(targetParams)) {
      map.set(k, v);
    }
    const serialized = Array.from(map.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
    return `${fmtpPrefix}${serialized}`;
  });

  if (!foundFmtp) {
    const rtpmapIdx = out.findIndex((l) => l.startsWith(`a=rtpmap:${opusPt} `));
    if (rtpmapIdx >= 0) {
      const serialized = Object.entries(targetParams)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      out.splice(rtpmapIdx + 1, 0, `${fmtpPrefix}${serialized}`);
    }
  }

  return out.join('\r\n');
}

export class WebRTCVoiceEngine {
  private myId: string;
  private sendSignal: (signal: Omit<WebRTCSignalPayload, 'fromId'>) => void;
  private onAutoplayBlocked: () => void;
  private onMicError: (msg: string) => void;
  private onLevels: (levels: Record<string, number>) => void;
  private onDiagnostics?: (diag: AudioDiagnostics) => void;

  private peers = new Map<string, RTCPeerConnection>();
  private peerMeta = new Map<string, PeerMeta>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private remoteAudios = new Map<string, HTMLAudioElement>();
  private analysers = new Map<string, AnalyserEntry>();

  private rawStream: MediaStream | null = null;
  private outboundStream: MediaStream | null = null;
  private studioChain: StudioChain | null = null;
  private studioFxActive = false;

  private audioContainer: HTMLDivElement | null = null;
  private rafId: number | null = null;
  private statsTimer: number | null = null;
  private lastLevelEmit = 0;
  private destroyed = false;
  private unsubCtxState: (() => void) | null = null;
  private visCleanup: (() => void) | null = null;

  private isSeated = false;
  private isMuted = false;
  private effectiveMode: AudioQualityMode = 'hq';
  private isAutoUpgraded = false;
  private isAutoDowngraded = false;
  private healthyStreak = 0;
  private poorStreak = 0;
  private activeSampleRate = 48000;
  private startStreamPromise: Promise<boolean> | null = null;
  private micNeedsRecovery = false;

  private settings: VoiceProcessingSettings = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    micDeviceId: '',
    outputDeviceId: '',
    voiceVolume: 0.9,
    roomAudioMode: 'hq',
    autoHqQuality: true,
    studioEnhancer: true,
  };

  constructor(opts: {
    myId: string;
    sendSignal: (signal: Omit<WebRTCSignalPayload, 'fromId'>) => void;
    onAutoplayBlocked: () => void;
    onMicError: (msg: string) => void;
    onLevels: (levels: Record<string, number>) => void;
    onDiagnostics?: (diag: AudioDiagnostics) => void;
  }) {
    this.myId = opts.myId;
    this.sendSignal = opts.sendSignal;
    this.onAutoplayBlocked = opts.onAutoplayBlocked;
    this.onMicError = opts.onMicError;
    this.onLevels = opts.onLevels;
    this.onDiagnostics = opts.onDiagnostics;

    if (typeof document !== 'undefined') {
      const existing = document.getElementById('zibbi-rtc-audio-bin');
      if (existing) existing.remove();
      const container = document.createElement('div');
      container.id = 'zibbi-rtc-audio-bin';
      // Never use display:none — mobile Safari/Chrome may throttle hidden <audio> elements
      container.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:0;height:0;opacity:0;overflow:hidden;pointer-events:none;';
      container.setAttribute('aria-hidden', 'true');
      document.body.appendChild(container);
      this.audioContainer = container;
    }

    // Never let a suspended/interrupted AudioContext silence the user's mic via Studio FX
    this.unsubCtxState = onAudioContextStateChange((state) => {
      if (this.destroyed) return;
      if (state !== 'running' && this.studioFxActive && this.isSeated && this.hasLiveMicTrack()) {
        this.rebuildOutboundStream();
        void this.syncLocalTrackToPeers(false);
      } else if (state === 'running' && this.isSeated && this.hasLiveMicTrack()) {
        if (this.effectiveMode === 'hq' && this.settings.studioEnhancer && !this.studioFxActive) {
          this.rebuildOutboundStream();
          void this.syncLocalTrackToPeers(false);
        }
      }
    });

    if (typeof document !== 'undefined') {
      const onVis = () => {
        if (this.destroyed) return;
        if (document.visibilityState === 'visible') {
          void this.onResumeFromBackground();
        }
      };
      document.addEventListener('visibilitychange', onVis);
      this.visCleanup = () => document.removeEventListener('visibilitychange', onVis);
    }

    this.startLevelLoop();
    this.startStatsLoop();
    this.emitDiagnostics(null, null, null);
  }

  private hasLiveMicTrack(): boolean {
    if (!this.rawStream) return false;
    return this.rawStream.getAudioTracks().some((t) => t.readyState === 'live');
  }

  private getMeta(peerId: string): PeerMeta {
    let meta = this.peerMeta.get(peerId);
    if (!meta) {
      meta = {
        makingOffer: false,
        ignoreOffer: false,
        isSettingRemoteAnswerPending: false,
        needsRenegotiation: false,
        iceRestarts: 0,
        disconnectTimer: null,
        lastBytesSent: 0,
        lastBytesReceived: 0,
        lastStatsTs: 0,
      };
      this.peerMeta.set(peerId, meta);
    }
    return meta;
  }

  private startLevelLoop(): void {
    const tick = (ts: number) => {
      if (this.destroyed) return;
      this.rafId = window.requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) return;
      if (ts - this.lastLevelEmit < 75) return; // ~13Hz — smooth neon rings
      this.lastLevelEmit = ts;

      const levels: Record<string, number> = {};
      for (const [id, entry] of this.analysers.entries()) {
        if (id === this.myId && (!this.isSeated || this.isMuted)) {
          levels[id] = 0;
          continue;
        }
        entry.analyser.getByteFrequencyData(entry.data);
        let sum = 0;
        const len = Math.min(36, entry.data.length);
        for (let i = 0; i < len; i++) sum += entry.data[i];
        const avg = sum / len / 255;
        levels[id] = Math.min(1, avg * 2.0);
      }
      this.onLevels(levels);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private startStatsLoop(): void {
    this.statsTimer = window.setInterval(() => {
      void this.collectStatsAndAutoAdapt();
    }, 2500);
  }

  private emitDiagnostics(
    rttMs: number | null,
    packetLossPct: number | null,
    liveBitrateKbps: number | null,
  ): void {
    if (!this.onDiagnostics) return;
    let connectedPeers = 0;
    for (const pc of this.peers.values()) {
      if (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        connectedPeers += 1;
      }
    }
    this.onDiagnostics({
      roomMode: this.settings.roomAudioMode,
      effectiveMode: this.effectiveMode,
      autoHq: this.settings.autoHqQuality,
      isAutoUpgraded: this.isAutoUpgraded,
      isAutoDowngraded: this.isAutoDowngraded,
      connectedPeers,
      totalPeers: this.peers.size,
      sampleRateHz: this.effectiveMode === 'hq' ? Math.max(44100, this.activeSampleRate) : Math.min(24000, this.activeSampleRate || 24000),
      targetBitrateKbps: this.effectiveMode === 'hq' ? 128 : 32,
      liveBitrateKbps,
      rttMs,
      packetLossPct,
      micActive: this.isSeated && Boolean(this.rawStream),
      studioFxActive: this.studioFxActive && this.isSeated,
      networkType: getNetworkEffectiveType(),
    });
  }

  private async collectStatsAndAutoAdapt(): Promise<void> {
    let rttSum = 0;
    let rttCount = 0;
    let lostTotal = 0;
    let packetsTotal = 0;
    let totalBps = 0;
    let hasBitrateSample = false;

    const now = Date.now();

    for (const [peerId, pc] of this.peers.entries()) {
      if (pc.connectionState !== 'connected' && pc.iceConnectionState !== 'connected' && pc.iceConnectionState !== 'completed') {
        continue;
      }
      try {
        const stats = await pc.getStats();
        const meta = this.getMeta(peerId);
        let bytesSentNow = meta.lastBytesSent;
        let bytesRecvNow = meta.lastBytesReceived;

        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
            rttSum += report.currentRoundTripTime * 1000;
            rttCount += 1;
          }
          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            const lost = typeof report.packetsLost === 'number' ? Math.max(0, report.packetsLost) : 0;
            const recv = typeof report.packetsReceived === 'number' ? Math.max(0, report.packetsReceived) : 0;
            lostTotal += lost;
            packetsTotal += lost + recv;
            if (typeof report.bytesReceived === 'number') bytesRecvNow = report.bytesReceived;
          }
          if (report.type === 'outbound-rtp' && report.kind === 'audio') {
            if (typeof report.bytesSent === 'number') bytesSentNow = report.bytesSent;
          }
        });

        if (meta.lastStatsTs > 0 && now > meta.lastStatsTs) {
          const dtSec = (now - meta.lastStatsTs) / 1000;
          const deltaSent = Math.max(0, bytesSentNow - meta.lastBytesSent);
          const deltaRecv = Math.max(0, bytesRecvNow - meta.lastBytesReceived);
          totalBps += ((deltaSent + deltaRecv) * 8) / dtSec;
          hasBitrateSample = true;
        }
        meta.lastBytesSent = bytesSentNow;
        meta.lastBytesReceived = bytesRecvNow;
        meta.lastStatsTs = now;
      } catch {
        // Ignore transient getStats errors
      }
    }

    const rttMs = rttCount > 0 ? Math.round(rttSum / rttCount) : null;
    const packetLossPct = packetsTotal > 10 ? Number(((lostTotal / packetsTotal) * 100).toFixed(1)) : null;
    const liveBitrateKbps = hasBitrateSample ? Math.round(totalBps / 1000) : null;
    const netType = getNetworkEffectiveType();

    // Auto-Convert to High Quality logic
    if (this.settings.autoHqQuality) {
      const healthy = isNetworkHealthyForHq(rttMs, packetLossPct, netType);
      const poor = isNetworkPoorForHq(rttMs, packetLossPct, netType);

      if (healthy) {
        this.healthyStreak += 1;
        this.poorStreak = 0;
      } else if (poor) {
        this.poorStreak += 1;
        this.healthyStreak = 0;
      } else {
        this.healthyStreak = 0;
        this.poorStreak = 0;
      }

      if (this.effectiveMode !== 'hq' && (this.peers.size === 0 ? healthy : this.healthyStreak >= 1)) {
        await this.switchEffectiveMode('hq', this.settings.roomAudioMode === 'normal', false);
      } else if (this.effectiveMode === 'hq' && this.poorStreak >= 2) {
        await this.switchEffectiveMode('normal', false, true);
      }
    } else {
      this.healthyStreak = 0;
      this.poorStreak = 0;
      if (this.effectiveMode !== this.settings.roomAudioMode) {
        await this.switchEffectiveMode(this.settings.roomAudioMode, false, false);
      }
    }

    this.emitDiagnostics(rttMs, packetLossPct, liveBitrateKbps);
  }

  private async switchEffectiveMode(
    nextMode: AudioQualityMode,
    autoUpgraded: boolean,
    autoDowngraded: boolean,
  ): Promise<void> {
    const modeChanged = this.effectiveMode !== nextMode;
    this.effectiveMode = nextMode;
    this.isAutoUpgraded = autoUpgraded;
    this.isAutoDowngraded = autoDowngraded;

    if (!modeChanged) return;

    this.activeSampleRate = nextMode === 'hq' ? 48000 : 24000;

    if (this.isSeated && this.rawStream) {
      // Rebuild processing chain cleanly for HQ Studio Enhancer vs raw Normal mono
      this.rebuildOutboundStream();
      await this.syncLocalTrackToPeers(true);
    } else {
      for (const [peerId, pc] of this.peers.entries()) {
        await this.applySenderBitrate(pc, nextMode);
        if (this.myId > peerId) {
          this.scheduleOrSendOffer(peerId, pc);
        }
      }
    }
    this.emitDiagnostics(null, null, null);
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

  private teardownStudioChain(): void {
    if (this.studioChain) {
      const c = this.studioChain;
      try {
        c.source.disconnect();
        c.highpass.disconnect();
        c.warmth.disconnect();
        c.presence.disconnect();
        c.compressor.disconnect();
        c.makeup.disconnect();
        c.destination.disconnect();
        for (const t of c.destination.stream.getTracks()) t.stop();
      } catch {
        // Ignore
      }
      this.studioChain = null;
    }
    this.studioFxActive = false;
  }

  private rebuildOutboundStream(): void {
    this.teardownStudioChain();
    if (!this.rawStream) {
      this.outboundStream = null;
      this.detachAnalyser(this.myId);
      return;
    }

    const rawTrack = this.rawStream.getAudioTracks()[0];
    if (rawTrack) {
      const s = rawTrack.getSettings?.();
      if (s?.sampleRate) this.activeSampleRate = s.sampleRate;
    }

    const wantStudioFx = this.effectiveMode === 'hq' && this.settings.studioEnhancer;
    const ctx = wantStudioFx ? getAudioContext() : null;

    // Crucial safety: only route through Web Audio graph if AudioContext is actively running,
    // otherwise bypass straight to rawStream so user audio is NEVER silenced by suspended autoplay state!
    if (wantStudioFx && ctx && ctx.state === 'running') {
      try {
        const source = ctx.createMediaStreamSource(this.rawStream);

        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 72; // Cut AC hum & plosive rumble

        const warmth = ctx.createBiquadFilter();
        warmth.type = 'lowshelf';
        warmth.frequency.value = 180;
        warmth.gain.value = 0.8;

        const presence = ctx.createBiquadFilter();
        presence.type = 'peaking';
        presence.frequency.value = 3200;
        presence.Q.value = 1.1;
        presence.gain.value = 2.2; // Crisp vocal presence

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -18;
        compressor.knee.value = 12;
        compressor.ratio.value = 3.0;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.14;

        const makeup = ctx.createGain();
        makeup.gain.value = 1.12;

        const destination = ctx.createMediaStreamDestination();

        source.connect(highpass);
        highpass.connect(warmth);
        warmth.connect(presence);
        presence.connect(compressor);
        compressor.connect(makeup);
        makeup.connect(destination);

        this.studioChain = { source, highpass, warmth, presence, compressor, makeup, destination };
        this.outboundStream = destination.stream;
        this.studioFxActive = true;
      } catch {
        this.outboundStream = this.rawStream;
        this.studioFxActive = false;
      }
    } else {
      this.outboundStream = this.rawStream;
      this.studioFxActive = false;
    }

    this.applyMuteState();
    this.attachAnalyser(this.myId, this.outboundStream);
  }

  /** Instant zero-latency mute without waiting for server round-trip */
  setImmediateMute(muted: boolean): void {
    this.isMuted = muted;
    this.applyMuteState();
  }

  /** Called after first user gesture resumes AudioContext so remote audios & Studio FX wake up */
  async onAudioUnlocked(): Promise<void> {
    await this.unlockAllRemoteAudio();
    if (this.isSeated && this.rawStream && this.effectiveMode === 'hq' && this.settings.studioEnhancer && !this.studioFxActive) {
      this.rebuildOutboundStream();
      await this.syncLocalTrackToPeers(false);
    }
    for (const [peerId, audio] of this.remoteAudios.entries()) {
      const stream = audio.srcObject;
      if (stream instanceof MediaStream && !this.analysers.has(peerId)) {
        this.attachAnalyser(peerId, stream);
      }
    }
    if (this.isSeated && this.outboundStream && !this.analysers.has(this.myId)) {
      this.attachAnalyser(this.myId, this.outboundStream);
    }
    this.emitDiagnostics(null, null, null);
  }

  /** Called when unmuting or returning from mobile background to ensure hardware mic track is still live */
  async ensureLiveMic(): Promise<boolean> {
    if (!this.isSeated) return false;
    if (this.hasLiveMicTrack() && !this.micNeedsRecovery) {
      this.applyMuteState();
      return true;
    }
    this.micNeedsRecovery = false;
    const ok = await this.startLocalStream();
    if (ok) {
      this.applyMuteState();
      await this.syncLocalTrackToPeers(false);
    }
    this.emitDiagnostics(null, null, null);
    return ok;
  }

  /** Full mobile background wake-up: resume audio, recover killed mic track, and kick disconnected peers */
  async onResumeFromBackground(): Promise<void> {
    if (this.destroyed) return;
    await resumeAudioContext();
    await this.unlockAllRemoteAudio();
    if (this.isSeated && (!this.hasLiveMicTrack() || this.micNeedsRecovery)) {
      await this.ensureLiveMic();
    } else if (this.isSeated && this.hasLiveMicTrack()) {
      this.applyMuteState();
      this.rebuildOutboundStream();
      await this.syncLocalTrackToPeers(false);
    }
    for (const [peerId, pc] of this.peers.entries()) {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        this.attemptIceRestart(peerId, pc);
      }
    }
    this.emitDiagnostics(null, null, null);
  }

  async updateRoleAndMute(isSeated: boolean, isMuted: boolean): Promise<boolean> {
    const wasSeated = this.isSeated;
    this.isSeated = isSeated;
    this.isMuted = isMuted;

    if (!isSeated) {
      this.micNeedsRecovery = false;
      // Strict audio role separation: release hardware mic immediately!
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
      this.emitDiagnostics(null, null, null);
      return true;
    }

    if (!wasSeated || !this.hasLiveMicTrack() || this.micNeedsRecovery) {
      this.micNeedsRecovery = false;
      const ok = await this.startLocalStream();
      if (!ok) {
        this.emitDiagnostics(null, null, null);
        return false;
      }
    }

    this.applyMuteState();
    await this.syncLocalTrackToPeers(!wasSeated);
    this.emitDiagnostics(null, null, null);
    return true;
  }

  private async startLocalStream(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.onMicError('Microphone API unavailable in this browser.');
      return false;
    }
    if (this.startStreamPromise) return this.startStreamPromise;

    this.startStreamPromise = (async () => {
      try {
        this.stopLocalStream();
        const baseDsp: MediaTrackConstraints = {
          echoCancellation: this.settings.echoCancellation,
          noiseSuppression: this.settings.noiseSuppression,
          autoGainControl: this.settings.autoGainControl,
          ...(this.settings.micDeviceId ? { deviceId: { exact: this.settings.micDeviceId } } : {}),
        };

        let stream: MediaStream;
        if (this.effectiveMode === 'hq') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                ...baseDsp,
                sampleRate: { ideal: 48000 },
                sampleSize: { ideal: 16 },
                channelCount: { ideal: 2 },
              },
              video: false,
            });
          } catch {
            try {
              stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                  ...baseDsp,
                  sampleRate: { ideal: 48000 },
                  channelCount: { ideal: 1 },
                },
                video: false,
              });
            } catch {
              stream = await navigator.mediaDevices.getUserMedia({ audio: baseDsp, video: false });
            }
          }
        } else {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                ...baseDsp,
                sampleRate: { ideal: 24000 },
                channelCount: { ideal: 1 },
              },
              video: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({ audio: baseDsp, video: false });
          }
        }

        // Handle OS killing mic track during phone call / screen lock / Bluetooth switch
        for (const track of stream.getAudioTracks()) {
          track.onended = () => {
            if (this.destroyed || this.rawStream !== stream) return;
            if (this.isSeated) {
              this.micNeedsRecovery = true;
              if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                void this.ensureLiveMic();
              }
            }
          };
        }

        if (this.destroyed || !this.isSeated) {
          for (const t of stream.getTracks()) t.stop();
          return false;
        }

        this.rawStream = stream;
        this.rebuildOutboundStream();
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
      } finally {
        this.startStreamPromise = null;
      }
    })();

    return this.startStreamPromise;
  }

  private stopLocalStream(): void {
    this.detachAnalyser(this.myId);
    this.teardownStudioChain();
    if (this.rawStream) {
      for (const t of this.rawStream.getTracks()) {
        t.onended = null;
        t.stop();
      }
      this.rawStream = null;
    }
    this.outboundStream = null;
  }

  private applyMuteState(): void {
    const enabled = this.isSeated && !this.isMuted;
    if (this.rawStream) {
      for (const track of this.rawStream.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
    if (this.outboundStream && this.outboundStream !== this.rawStream) {
      for (const track of this.outboundStream.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
  }

  async updateSettings(next: Partial<VoiceProcessingSettings>): Promise<void> {
    const micChanged = next.micDeviceId !== undefined && next.micDeviceId !== this.settings.micDeviceId;
    const dspChanged =
      (next.echoCancellation !== undefined && next.echoCancellation !== this.settings.echoCancellation) ||
      (next.noiseSuppression !== undefined && next.noiseSuppression !== this.settings.noiseSuppression) ||
      (next.autoGainControl !== undefined && next.autoGainControl !== this.settings.autoGainControl);
    const fxChanged = next.studioEnhancer !== undefined && next.studioEnhancer !== this.settings.studioEnhancer;
    const modePropChanged =
      (next.roomAudioMode !== undefined && next.roomAudioMode !== this.settings.roomAudioMode) ||
      (next.autoHqQuality !== undefined && next.autoHqQuality !== this.settings.autoHqQuality);

    this.settings = { ...this.settings, ...next };

    // Apply voice volume & output sink immediately to remote audios
    for (const audio of this.remoteAudios.values()) {
      audio.volume = Math.max(0, Math.min(1, this.settings.voiceVolume));
      if (next.outputDeviceId !== undefined) {
        void applySinkId(audio, next.outputDeviceId);
      }
    }

    if (modePropChanged) {
      const netType = getNetworkEffectiveType();
      if (this.settings.roomAudioMode === 'hq') {
        await this.switchEffectiveMode('hq', false, false);
      } else if (this.settings.autoHqQuality && isNetworkHealthyForHq(null, null, netType)) {
        await this.switchEffectiveMode('hq', true, false);
      } else {
        await this.switchEffectiveMode('normal', false, false);
      }
    }

    if (this.isSeated && this.rawStream) {
      if (micChanged) {
        const ok = await this.startLocalStream();
        if (ok) await this.syncLocalTrackToPeers(false);
      } else {
        if (dspChanged) {
          for (const track of this.rawStream.getAudioTracks()) {
            try {
              await track.applyConstraints({
                echoCancellation: this.settings.echoCancellation,
                noiseSuppression: this.settings.noiseSuppression,
                autoGainControl: this.settings.autoGainControl,
              });
            } catch {
              // Browser rejected live constraint change
            }
          }
        }
        if (fxChanged) {
          this.rebuildOutboundStream();
          await this.syncLocalTrackToPeers(false);
        }
      }
    }
    this.emitDiagnostics(null, null, null);
  }

  private async applySenderBitrate(pc: RTCPeerConnection, mode: AudioQualityMode): Promise<void> {
    const targetBitrate = mode === 'hq' ? 128_000 : 32_000;
    for (const sender of pc.getSenders()) {
      if (sender.track && sender.track.kind !== 'audio') continue;
      if (typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = targetBitrate;
        (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).priority = 'high';
        (params.encodings[0] as RTCRtpEncodingParameters & { priority?: string; networkPriority?: string }).networkPriority = 'high';
        await sender.setParameters(params);
      } catch {
        // Ignore browser-specific setParameters rejections
      }
    }
  }

  private async syncLocalTrackToPeers(renegotiate: boolean): Promise<void> {
    const audioTrack = this.outboundStream?.getAudioTracks()[0] ?? null;
    for (const [peerId, pc] of this.peers.entries()) {
      const transceiver = pc.getTransceivers().find((t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio');
      if (transceiver && transceiver.direction !== 'sendrecv' && transceiver.direction !== 'stopped') {
        try {
          transceiver.direction = 'sendrecv';
        } catch {
          // Ignore
        }
      }
      const sender = transceiver?.sender ?? pc.getSenders().find((s) => s.track?.kind === 'audio' || s.track === null);
      if (sender) {
        try {
          await sender.replaceTrack(audioTrack);
        } catch {
          if (audioTrack && this.outboundStream) pc.addTrack(audioTrack, this.outboundStream);
        }
      } else if (audioTrack && this.outboundStream) {
        pc.addTrack(audioTrack, this.outboundStream);
      }
      await this.applySenderBitrate(pc, this.effectiveMode);
      if (renegotiate) {
        this.scheduleOrSendOffer(peerId, pc);
      }
    }
  }

  private scheduleOrSendOffer(peerId: string, pc: RTCPeerConnection, iceRestart = false): void {
    const meta = this.getMeta(peerId);
    if (pc.signalingState !== 'stable' || meta.makingOffer) {
      meta.needsRenegotiation = true;
      return;
    }
    void this.createAndSendOffer(peerId, pc, iceRestart);
  }

  private ensurePeer(peerId: string): RTCPeerConnection {
    let pc = this.peers.get(peerId);
    if (pc && pc.connectionState !== 'closed') return pc;
    if (pc) this.removePeer(peerId);

    pc = new RTCPeerConnection(RTC_CONFIG);
    this.peers.set(peerId, pc);
    const meta = this.getMeta(peerId);

    // Ensure every listener/speaker can receive remote audio on a bidirectional transceiver
    const transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
    if (this.outboundStream && this.isSeated) {
      const track = this.outboundStream.getAudioTracks()[0];
      if (track) {
        void transceiver.sender.replaceTrack(track).then(() => {
          void this.applySenderBitrate(pc!, this.effectiveMode);
        });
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
      this.attachRemoteAudio(peerId, stream, ev.track);
    };

    pc.onconnectionstatechange = () => {
      if (!pc) return;
      if (pc.connectionState === 'connected') {
        meta.iceRestarts = 0;
        if (meta.disconnectTimer !== null) {
          window.clearTimeout(meta.disconnectTimer);
          meta.disconnectTimer = null;
        }
        void this.applySenderBitrate(pc, this.effectiveMode);
        this.emitDiagnostics(null, null, null);
      } else if (pc.connectionState === 'disconnected') {
        if (meta.disconnectTimer !== null) window.clearTimeout(meta.disconnectTimer);
        meta.disconnectTimer = window.setTimeout(() => {
          meta.disconnectTimer = null;
          if (pc && (pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected')) {
            this.attemptIceRestart(peerId, pc);
          }
        }, 2400);
      } else if (pc.connectionState === 'failed') {
        this.attemptIceRestart(peerId, pc);
      } else if (pc.connectionState === 'closed') {
        this.removePeer(peerId);
      }
    };

    return pc;
  }

  private attemptIceRestart(peerId: string, pc: RTCPeerConnection): void {
    const meta = this.getMeta(peerId);
    if (meta.iceRestarts >= 3) {
      // Final recovery: tell remote peer to rebuild connection cleanly
      this.removePeer(peerId);
      this.sendSignal({ toId: peerId, kind: 'request-audio' });
      return;
    }
    meta.iceRestarts += 1;
    try {
      pc.restartIce();
    } catch {
      // Fallback via offer with iceRestart flag
    }
    this.scheduleOrSendOffer(peerId, pc, true);
  }

  private attachRemoteAudio(peerId: string, stream: MediaStream, track?: MediaStreamTrack): void {
    this.attachAnalyser(peerId, stream);
    let audio = this.remoteAudios.get(peerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.muted = false;
      audio.setAttribute('playsinline', 'true');
      audio.setAttribute('webkit-playsinline', 'true');
      audio.volume = Math.max(0, Math.min(1, this.settings.voiceVolume));
      if (this.settings.outputDeviceId) {
        void applySinkId(audio, this.settings.outputDeviceId);
      }
      audio.onloadedmetadata = () => {
        audio?.play().catch(() => this.onAutoplayBlocked());
      };
      audio.onpause = () => {
        if (!this.destroyed && audio?.srcObject) {
          audio.play().catch(() => {});
        }
      };
      this.audioContainer?.appendChild(audio);
      this.remoteAudios.set(peerId, audio);
    }
    audio.srcObject = stream;
    audio.play().catch(() => {
      this.onAutoplayBlocked();
    });

    if (track) {
      track.onunmute = () => {
        this.attachAnalyser(peerId, stream);
        audio?.play().catch(() => this.onAutoplayBlocked());
      };
    }
  }

  private async flushPendingIce(peerId: string, pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingIce.get(peerId);
    if (!queued || queued.length === 0) return;
    this.pendingIce.delete(peerId);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidate after restart
      }
    }
  }

  private async createAndSendOffer(peerId: string, pc: RTCPeerConnection, iceRestart = false): Promise<void> {
    const meta = this.getMeta(peerId);
    if (meta.makingOffer) return;
    try {
      meta.makingOffer = true;
      meta.needsRenegotiation = false;
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (pc.signalingState !== 'stable') return;
      const tunedSdp = tuneOpusSdp(offer.sdp || '', this.effectiveMode);
      await pc.setLocalDescription({ type: offer.type, sdp: tunedSdp });
      this.sendSignal({
        toId: peerId,
        kind: 'offer',
        data: pc.localDescription ? pc.localDescription.toJSON() : { type: offer.type, sdp: tunedSdp },
      });
    } catch {
      // Polite peer or transient race handles retry
    } finally {
      meta.makingOffer = false;
      if (meta.needsRenegotiation && pc.signalingState === 'stable') {
        meta.needsRenegotiation = false;
        void this.createAndSendOffer(peerId, pc);
      }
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
        // Deterministic initiator prevents offer glare on initial connect
        if (this.myId > peerId) {
          void this.createAndSendOffer(peerId, pc);
        } else {
          // Ask the initiator to send an offer in case they connected before us
          this.sendSignal({ toId: peerId, kind: 'request-audio' });
        }
      }
    }
    this.emitDiagnostics(null, null, null);
  }

  async handleSignal(signal: WebRTCSignalPayload): Promise<void> {
    if (signal.toId !== this.myId || signal.fromId === this.myId) return;
    const peerId = signal.fromId;

    if (signal.kind === 'request-audio') {
      const pc = this.ensurePeer(peerId);
      this.scheduleOrSendOffer(peerId, pc, pc.connectionState === 'failed' || pc.connectionState === 'disconnected');
      return;
    }

    const pc = this.ensurePeer(peerId);
    const meta = this.getMeta(peerId);
    const polite = this.myId < peerId;

    try {
      if (signal.kind === 'offer' && signal.data) {
        const desc = signal.data as RTCSessionDescriptionInit;
        const readyForOffer =
          !meta.makingOffer && (pc.signalingState === 'stable' || meta.isSettingRemoteAnswerPending);
        const offerCollision = !readyForOffer;

        meta.ignoreOffer = !polite && offerCollision;
        if (meta.ignoreOffer) return;

        if (offerCollision && pc.signalingState !== 'stable') {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }

        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        await this.flushPendingIce(peerId, pc);

        const answer = await pc.createAnswer();
        const tunedSdp = tuneOpusSdp(answer.sdp || '', this.effectiveMode);
        await pc.setLocalDescription({ type: answer.type, sdp: tunedSdp });
        await this.applySenderBitrate(pc, this.effectiveMode);

        this.sendSignal({
          toId: peerId,
          kind: 'answer',
          data: pc.localDescription ? pc.localDescription.toJSON() : { type: answer.type, sdp: tunedSdp },
        });
      } else if (signal.kind === 'answer' && signal.data) {
        const desc = signal.data as RTCSessionDescriptionInit;
        if (pc.signalingState !== 'have-local-offer') return;
        meta.isSettingRemoteAnswerPending = true;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(desc));
          await this.flushPendingIce(peerId, pc);
          await this.applySenderBitrate(pc, this.effectiveMode);
        } finally {
          meta.isSettingRemoteAnswerPending = false;
        }
        if (meta.needsRenegotiation && (pc.signalingState as RTCSignalingState) === 'stable') {
          meta.needsRenegotiation = false;
          void this.createAndSendOffer(peerId, pc);
        }
      } else if (signal.kind === 'ice' && signal.data) {
        const cand = signal.data as RTCIceCandidateInit;
        if (!pc.remoteDescription || !pc.remoteDescription.type) {
          const list = this.pendingIce.get(peerId) ?? [];
          if (list.length < 64) list.push(cand);
          this.pendingIce.set(peerId, list);
          return;
        }
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          if (!meta.ignoreOffer) {
            // Re-buffer once if browser still transitioning signaling state
            const list = this.pendingIce.get(peerId) ?? [];
            if (list.length < 64) list.push(cand);
            this.pendingIce.set(peerId, list);
          }
        }
      }
    } catch {
      // Recover cleanly on transient glare
    }
  }

  async unlockAllRemoteAudio(): Promise<void> {
    for (const audio of this.remoteAudios.values()) {
      try {
        await audio.play();
      } catch {
        // Still blocked by browser policy
      }
    }
  }

  removePeer(peerId: string): void {
    const meta = this.peerMeta.get(peerId);
    if (meta?.disconnectTimer !== null && meta?.disconnectTimer !== undefined) {
      window.clearTimeout(meta.disconnectTimer);
    }
    this.peerMeta.delete(peerId);
    this.pendingIce.delete(peerId);

    const pc = this.peers.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignore
      }
      this.peers.delete(peerId);
    }
    const audio = this.remoteAudios.get(peerId);
    if (audio) {
      audio.onpause = null;
      audio.srcObject = null;
      audio.remove();
      this.remoteAudios.delete(peerId);
    }
    this.detachAnalyser(peerId);
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubCtxState?.();
    this.unsubCtxState = null;
    this.visCleanup?.();
    this.visCleanup = null;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    this.stopLocalStream();
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.audioContainer?.remove();
    this.audioContainer = null;
  }
}
