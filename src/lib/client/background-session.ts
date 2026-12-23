/**
 * Keeps live voice rooms active on mobile browsers (iOS Safari & Android Chrome)
 * when the user switches apps or turns off the screen:
 *  1) Plays a tiny generated silent WAV loop via <audio playsInline> so the OS
 *     retains the tab's active audio session.
 *  2) Publishes live Media Session metadata + lock-screen / notification actions.
 */

export interface BackgroundSessionMeta {
  roomTitle: string;
  roomId: string;
  trackTitle?: string;
  activeSpeaker?: string;
  isSeated: boolean;
  isMuted: boolean;
}

export interface BackgroundSessionCallbacks {
  onToggleMute: () => void;
  onResumeAudio: () => void;
}

function buildSilentWavBlobUrl(): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return null;
  }
  try {
    const sampleRate = 8000;
    const durationSec = 1;
    const numSamples = sampleRate * durationSec;
    const dataSize = numSamples * 2; // 16-bit mono PCM
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) {
        view.setUint8(offset + i, s.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    // Near-silent 1-LSB values prevent aggressive OS silence suspension while remaining inaudible
    for (let i = 0; i < numSamples; i++) {
      view.setInt16(44 + i * 2, i % 64 === 0 ? 1 : 0, true);
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

const ARTWORK_SVG_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#8b5cf6"/><stop offset="55%" stop-color="#ec4899"/><stop offset="100%" stop-color="#f97316"/>' +
      '</linearGradient></defs>' +
      '<rect width="256" height="256" rx="56" fill="#0b071a"/>' +
      '<rect x="20" y="20" width="216" height="216" rx="44" fill="url(#g)"/>' +
      '<text x="128" y="168" font-family="system-ui,sans-serif" font-size="128" font-weight="800" text-anchor="middle" fill="#ffffff">Z</text>' +
      '</svg>',
  );

export class BackgroundSessionManager {
  private audioEl: HTMLAudioElement | null = null;
  private blobUrl: string | null = null;
  private active = false;
  private cb: BackgroundSessionCallbacks;
  private lastMeta: BackgroundSessionMeta | null = null;

  constructor(cb: BackgroundSessionCallbacks) {
    this.cb = cb;
  }

  async start(meta: BackgroundSessionMeta): Promise<void> {
    this.active = true;
    this.lastMeta = meta;
    this.setupMediaSession(meta);

    if (typeof document === 'undefined') return;
    if (!this.audioEl) {
      const url = buildSilentWavBlobUrl();
      if (url) {
        this.blobUrl = url;
        const el = document.createElement('audio');
        el.id = 'zibbi-bg-keepalive';
        el.src = url;
        el.loop = true;
        el.preload = 'auto';
        el.volume = 0.01;
        el.setAttribute('playsinline', 'true');
        el.setAttribute('webkit-playsinline', 'true');
        el.style.cssText =
          'position:fixed;left:-9999px;top:-9999px;width:0;height:0;opacity:0;pointer-events:none;';
        el.setAttribute('aria-hidden', 'true');
        el.onpause = () => {
          if (this.active && !el.ended) {
            // If mobile OS paused the silent keepalive while active in a room, attempt gentle resume
            void el.play().catch(() => {});
          }
        };
        document.body.appendChild(el);
        this.audioEl = el;
      }
    }

    if (this.audioEl && this.audioEl.paused) {
      try {
        await this.audioEl.play();
      } catch {
        // Autoplay may wait until next user tap
      }
    }
  }

  async ensurePlaying(): Promise<void> {
    if (!this.active) return;
    if (this.audioEl && this.audioEl.paused) {
      try {
        await this.audioEl.play();
      } catch {
        // Ignore until gesture
      }
    } else if (!this.audioEl && this.lastMeta) {
      await this.start(this.lastMeta);
    }
    this.syncPlaybackState();
  }

  update(meta: BackgroundSessionMeta): void {
    this.lastMeta = meta;
    if (!this.active) return;
    this.setupMediaSession(meta);
  }

  private syncPlaybackState(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = this.active ? 'playing' : 'none';
    } catch {
      // Ignore unsupported browsers
    }
  }

  private setupMediaSession(meta: BackgroundSessionMeta): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const statusParts: string[] = [];
    if (meta.activeSpeaker) statusParts.push(`${meta.activeSpeaker} speaking`);
    else if (meta.isSeated) statusParts.push(meta.isMuted ? 'Mic muted' : 'Mic live');
    else statusParts.push('Listening live');
    if (meta.trackTitle) statusParts.push(meta.trackTitle);

    try {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: meta.roomTitle || `Zibbi Room ${meta.roomId}`,
          artist: statusParts.join(' • '),
          album: `Zibbi Voice Lounge • ${meta.roomId}`,
          artwork: [
            { src: ARTWORK_SVG_URL, sizes: '256x256', type: 'image/svg+xml' },
            { src: ARTWORK_SVG_URL, sizes: '512x512', type: 'image/svg+xml' },
          ],
        });
      }
      navigator.mediaSession.playbackState = 'playing';

      navigator.mediaSession.setActionHandler('play', () => {
        this.cb.onResumeAudio();
        void this.ensurePlaying();
        if (this.lastMeta?.isSeated && this.lastMeta.isMuted) {
          this.cb.onToggleMute();
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (this.lastMeta?.isSeated && !this.lastMeta.isMuted) {
          this.cb.onToggleMute();
        }
        // Re-assert playing state so the room listener stays alive
        void this.ensurePlaying();
      });
      // Optional microphone toggle handler on modern Chromium OS overlays
      try {
        navigator.mediaSession.setActionHandler(
          'togglemicrophone' as MediaSessionAction,
          () => {
            if (this.lastMeta?.isSeated) this.cb.onToggleMute();
          },
        );
      } catch {
        // Not supported in this browser
      }
    } catch {
      // Ignore Media Session errors
    }
  }

  stop(): void {
    this.active = false;
    this.lastMeta = null;
    if (this.audioEl) {
      try {
        this.audioEl.onpause = null;
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
        this.audioEl.remove();
      } catch {
        // Ignore
      }
      this.audioEl = null;
    }
    if (this.blobUrl) {
      try {
        URL.revokeObjectURL(this.blobUrl);
      } catch {
        // Ignore
      }
      this.blobUrl = null;
    }
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        try {
          navigator.mediaSession.setActionHandler('togglemicrophone' as MediaSessionAction, null);
        } catch {
          // Ignore
        }
      } catch {
        // Ignore
      }
    }
  }
}
