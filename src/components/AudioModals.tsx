'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Flame,
  FlaskConical,
  Gift,
  Heart,
  Link2,
  Lock,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Unlock,
  Upload,
  UserMinus,
  Volume2,
  X,
} from 'lucide-react';
import type { AudioDiagnostics } from '@/lib/client/webrtc-engine';
import { BUILT_IN_TRACKS, QUICK_GIFTS, SOUNDBOARD_COOLDOWN_MS, SOUNDBOARD_EFFECTS } from '@/lib/constants';
import type {
  AudioQualityMode,
  ConnectionStatus,
  Participant,
  ReactionKind,
  RoomSnapshot,
  SeatState,
  SoundEffectId,
} from '@/lib/types';
import { AvatarSvg } from './AvatarSvg';

function ModalFrame({ title, icon, onClose, children }: { title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h3>
            {icon} {title}
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- MUSIC DRAWER ---------- */
export function MusicModal({
  room,
  canControl,
  voiceVolume,
  musicVolume,
  customTrackName,
  onVoiceVolume,
  onMusicVolume,
  onControlMusic,
  onUploadLocalFile,
  onClose,
}: {
  room: RoomSnapshot;
  canControl: boolean;
  voiceVolume: number;
  musicVolume: number;
  customTrackName: string | null;
  onVoiceVolume: (v: number) => void;
  onMusicVolume: (v: number) => void;
  onControlMusic: (patch: { trackId?: string; trackTitle?: string; trackArtist?: string; isPlaying?: boolean; offsetSec?: number }) => void;
  onUploadLocalFile: (file: File) => void;
  onClose: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const update = () => {
      const base = room.music.offsetSec || 0;
      if (room.music.isPlaying) {
        setElapsed(Math.min(room.music.durationSec, base + (Date.now() - room.music.startedAt) / 1000));
      } else {
        setElapsed(base);
      }
    };
    update();
    const iv = window.setInterval(update, 500);
    return () => window.clearInterval(iv);
  }, [room.music]);

  const idx = Math.max(0, BUILT_IN_TRACKS.findIndex((t) => t.id === room.music.trackId));
  const fmt = (sec: number) => {
    const s = Math.floor(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  return (
    <ModalFrame title="Room Music & Karaoke" icon={<Music size={17} color="#f472b6" />} onClose={onClose}>
      <div
        className="list-card"
        style={{
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: 10,
          background: 'linear-gradient(135deg, rgba(109,40,217,0.28), rgba(236,72,153,0.18))',
          borderColor: 'rgba(192,132,252,0.4)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {room.music.trackTitle}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {room.music.trackArtist} {room.music.isPlaying ? '• Playing (Synced)' : '• Paused'}
            </div>
          </div>
          {room.music.isPlaying && (
            <span className="eq-bars"><i /><i /><i /></span>
          )}
        </div>

        <input
          type="range"
          min={0}
          max={room.music.durationSec}
          value={Math.floor(elapsed)}
          disabled={!canControl}
          className="range-slider"
          onChange={(e) => onControlMusic({ offsetSec: Number(e.target.value) })}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}>
          <span>{fmt(elapsed)}</span>
          <span>{fmt(room.music.durationSec)}</span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
          <button
            type="button"
            className="icon-btn"
            disabled={!canControl}
            onClick={() => {
              const prev = BUILT_IN_TRACKS[(idx - 1 + BUILT_IN_TRACKS.length) % BUILT_IN_TRACKS.length];
              onControlMusic({ trackId: prev.id, isPlaying: true, offsetSec: 0 });
            }}
            aria-label="Previous track"
          >
            <SkipBack size={16} />
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!canControl}
            style={{ borderRadius: 99, padding: '8px 22px' }}
            onClick={() => onControlMusic({ isPlaying: !room.music.isPlaying })}
          >
            {room.music.isPlaying ? <Pause size={16} /> : <Play size={16} />}
            {room.music.isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={!canControl}
            onClick={() => {
              const next = BUILT_IN_TRACKS[(idx + 1) % BUILT_IN_TRACKS.length];
              onControlMusic({ trackId: next.id, isPlaying: true, offsetSec: 0 });
            }}
            aria-label="Next track"
          >
            <SkipForward size={16} />
          </button>
        </div>
        {!canControl && (
          <div style={{ fontSize: 11, color: '#fde68a', textAlign: 'center' }}>
            Take a mic seat or host role to control room music.
          </div>
        )}
      </div>

      {/* Independent Volume Sliders */}
      <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Mic size={13} /> Voice Volume</span>
          <span>{Math.round(voiceVolume * 100)}%</span>
        </div>
        <input type="range" min={0} max={100} value={Math.round(voiceVolume * 100)} className="range-slider" onChange={(e) => onVoiceVolume(Number(e.target.value) / 100)} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginTop: 4 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Volume2 size={13} /> Music Volume</span>
          <span>{Math.round(musicVolume * 100)}%</span>
        </div>
        <input type="range" min={0} max={100} value={Math.round(musicVolume * 100)} className="range-slider" onChange={(e) => onMusicVolume(Number(e.target.value) / 100)} />
      </div>

      {/* Curated Synthesized Tracks */}
      <div className="field-label" style={{ marginBottom: 0 }}>Built-In Backing Tracks</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {BUILT_IN_TRACKS.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={!canControl}
            className="list-card"
            style={{
              cursor: canControl ? 'pointer' : 'not-allowed',
              borderColor: room.music.trackId === t.id ? t.accentColor : undefined,
            }}
            onClick={() => onControlMusic({ trackId: t.id, isPlaying: true, offsetSec: 0 })}
          >
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{t.title}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.genre} • {t.bpm} BPM</div>
            </div>
            <span style={{ color: t.accentColor, fontWeight: 700, fontSize: 11 }}>
              {room.music.trackId === t.id && room.music.isPlaying ? 'LIVE' : 'PLAY'}
            </span>
          </button>
        ))}
      </div>

      {/* Local Audio Upload for Testing */}
      <label className="btn-ghost" style={{ cursor: 'pointer', width: '100%' }}>
        <Upload size={14} /> {customTrackName ? `Loaded: ${customTrackName}` : 'Upload Local Track / Karaoke (.mp3/.wav)'}
        <input
          type="file"
          accept="audio/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadLocalFile(f);
          }}
        />
      </label>
    </ModalFrame>
  );
}

/* ---------- SOUNDBOARD & SEAT REACTIONS ---------- */
export function SoundboardModal({
  room,
  me,
  cooldownLeftMs,
  onPlaySfx,
  onSeatReaction,
  onToggleGuestSfx,
  onClose,
}: {
  room: RoomSnapshot;
  me: Participant | undefined;
  cooldownLeftMs: number;
  onPlaySfx: (id: SoundEffectId) => void;
  onSeatReaction: (kind: ReactionKind) => void;
  onToggleGuestSfx: (enabled: boolean) => void;
  onClose: () => void;
}) {
  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const isSeated = me?.seatIndex !== null && me?.seatIndex !== undefined;
  const canSfx = isStaff || (isSeated && room.soundboardEnabledForGuests);
  const progress = Math.max(0, Math.min(1, cooldownLeftMs / SOUNDBOARD_COOLDOWN_MS));
  const circumference = 2 * Math.PI * 12;

  return (
    <ModalFrame title="Reactions & Soundboard" icon={<Sparkles size={17} color="#fde047" />} onClose={onClose}>
      <div className="field-label" style={{ marginBottom: 0 }}>
        <span>Over-Seat Reactions</span>
        {!isSeated && <span style={{ color: '#fda4af', textTransform: 'none' }}>Take a seat first</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
        {[
          { kind: 'heart', label: 'Heart', emoji: '❤️' },
          { kind: 'fire', label: 'Fire', emoji: '🔥' },
          { kind: 'laugh', label: 'Laugh', emoji: '😂' },
          { kind: 'clap', label: 'Clap', emoji: '👏' },
          { kind: 'crown', label: 'Crown', emoji: '👑' },
          { kind: 'dice', label: 'Dice 1-6', emoji: '🎲' },
          { kind: 'coin', label: 'Coin Flip', emoji: '🪙' },
          { kind: 'rps', label: 'RPS', emoji: '✊' },
        ].map((item) => (
          <button
            key={item.kind}
            type="button"
            disabled={!isSeated}
            className="glass-chip"
            style={{
              borderRadius: 14,
              padding: '10px 4px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
              fontSize: 11,
              fontWeight: 700,
            }}
            onClick={() => {
              onSeatReaction(item.kind as ReactionKind);
              onClose();
            }}
          >
            <span style={{ fontSize: 22 }}>{item.emoji}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="field-label" style={{ marginTop: 6, marginBottom: 0 }}>
        <span>Party Soundboard (Synced)</span>
        {cooldownLeftMs > 0 && !isStaff && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#fde047', textTransform: 'none' }}>
            <svg width="28" height="28" viewBox="0 0 28 28" style={{ transform: 'rotate(-90deg)' }}>
              <circle cx="14" cy="14" r="12" stroke="rgba(255,255,255,0.16)" strokeWidth="3" fill="none" />
              <circle
                cx="14"
                cy="14"
                r="12"
                stroke="#fbbf24"
                strokeWidth="3"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
              />
            </svg>
            {Math.ceil(cooldownLeftMs / 1000)}s
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {SOUNDBOARD_EFFECTS.map((sfx) => (
          <button
            key={sfx.id}
            type="button"
            disabled={!canSfx || (cooldownLeftMs > 0 && !isStaff)}
            className="list-card"
            style={{
              flexDirection: 'column',
              gap: 4,
              padding: '12px 6px',
              borderColor: `${sfx.color}55`,
              cursor: canSfx && (cooldownLeftMs <= 0 || isStaff) ? 'pointer' : 'not-allowed',
            }}
            onClick={() => onPlaySfx(sfx.id)}
          >
            <span style={{ fontSize: 24 }}>{sfx.emoji}</span>
            <span style={{ fontSize: 11.5, fontWeight: 700 }}>{sfx.label}</span>
          </button>
        ))}
      </div>

      {me?.role === 'owner' && (
        <div className="switch-row">
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>Allow guests to use soundboard</span>
          <button
            type="button"
            className={`switch-btn ${room.soundboardEnabledForGuests ? 'on' : ''}`}
            onClick={() => onToggleGuestSfx(!room.soundboardEnabledForGuests)}
            aria-label="Toggle guest soundboard"
          >
            <span className="switch-knob" />
          </button>
        </div>
      )}
    </ModalFrame>
  );
}

/* ---------- AUDIO SETTINGS MODAL ---------- */
export function AudioSettingsModal({
  roomAudioMode,
  autoHqQuality,
  canEditRoomMode,
  diagnostics,
  micLevel,
  echoCancellation,
  noiseSuppression,
  autoGainControl,
  studioEnhancer,
  musicDucking,
  micDeviceId,
  outputDeviceId,
  voiceVolume,
  musicVolume,
  sfxVolume,
  onRoomAudioModeChange,
  onChange,
  onClose,
}: {
  roomAudioMode: AudioQualityMode;
  autoHqQuality: boolean;
  canEditRoomMode: boolean;
  diagnostics: AudioDiagnostics | null;
  micLevel: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  studioEnhancer: boolean;
  musicDucking: boolean;
  micDeviceId: string;
  outputDeviceId: string;
  voiceVolume: number;
  musicVolume: number;
  sfxVolume: number;
  onRoomAudioModeChange: (patch: { audioMode?: AudioQualityMode; autoHqQuality?: boolean }) => void;
  onChange: (patch: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [sinkSupported, setSinkSupported] = useState(false);

  useEffect(() => {
    setSinkSupported(typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype);
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => {
          setMics(list.filter((d) => d.kind === 'audioinput'));
          setSpeakers(list.filter((d) => d.kind === 'audiooutput'));
        })
        .catch(() => {});
    }
  }, []);

  const effectiveMode = diagnostics?.effectiveMode ?? (autoHqQuality ? 'hq' : roomAudioMode);
  const statusLabel = diagnostics?.isAutoUpgraded
    ? 'Auto-Upgraded to HD'
    : diagnostics?.isAutoDowngraded
      ? 'Adaptive Normal (Auto-Recover)'
      : effectiveMode === 'hq'
        ? autoHqQuality
          ? 'HD 48kHz • Auto-HQ'
          : 'HD 48kHz Locked'
        : 'Normal 24kHz';

  return (
    <ModalFrame title="Voice & Audio Settings" icon={<Sliders size={17} color="#22d3ee" />} onClose={onClose}>
      {/* Room Audio Mode Selector */}
      <div className="audio-mode-card">
        <div className="field-label" style={{ marginBottom: 6 }}>
          <span>Room Audio Mode</span>
          <span
            style={{
              color: effectiveMode === 'hq' ? '#34d399' : '#93c5fd',
              textTransform: 'none',
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            {statusLabel}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {([
            { id: 'normal' as AudioQualityMode, title: 'Normal Mode', sub: '24kHz • 32 kbps • Data Saver', autoHq: false },
            { id: 'hq' as AudioQualityMode, title: 'High Quality', sub: '48kHz HD • 128 kbps • Stereo Opus', autoHq: true },
          ]).map((opt) => {
            const active = roomAudioMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={`audio-mode-btn ${active ? (opt.id === 'hq' ? 'active-hq' : 'active-normal') : ''}`}
                onClick={() =>
                  onRoomAudioModeChange({
                    audioMode: opt.id,
                    autoHqQuality: opt.autoHq,
                  })
                }
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800 }}>
                  {opt.id === 'hq' ? <Sparkles size={13} color="#34d399" /> : <Radio size={13} color="#93c5fd" />}
                  {opt.title}
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{opt.sub}</span>
              </button>
            );
          })}
        </div>

        <div className="switch-row" style={{ marginTop: 8, padding: '8px 10px' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700 }}>Auto-Convert to High Quality</div>
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              {canEditRoomMode
                ? 'Synced for whole room • auto-upgrades to 48kHz HD'
                : 'Local override • upgrades your voice to 48kHz HD'}
            </div>
          </div>
          <button
            type="button"
            className={`switch-btn ${autoHqQuality ? 'on' : ''}`}
            onClick={() => onRoomAudioModeChange({ autoHqQuality: !autoHqQuality })}
            aria-label="Toggle auto-convert to high quality"
          >
            <span className="switch-knob" />
          </button>
        </div>
      </div>

      {/* Live WebRTC Audio Diagnostics */}
      <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 700 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Activity size={13} color={effectiveMode === 'hq' ? '#34d399' : '#38bdf8'} /> Live Audio Engine Stats
          </span>
          <span style={{ fontSize: 11, color: diagnostics?.studioFxActive ? '#fde047' : 'var(--text-muted)' }}>
            {diagnostics?.studioFxActive ? 'Studio FX ON' : diagnostics?.micActive ? 'Raw Mic' : 'Listener Mode'}
          </span>
        </div>
        <div className="diag-grid">
          <div className="diag-cell">
            <span className="diag-label">Codec</span>
            <span className="diag-value">
              Opus {diagnostics ? `${Math.round(diagnostics.sampleRateHz / 1000)}k` : effectiveMode === 'hq' ? '48k' : '24k'}
            </span>
          </div>
          <div className="diag-cell">
            <span className="diag-label">Bitrate</span>
            <span className="diag-value">
              {diagnostics?.liveBitrateKbps !== null && diagnostics?.liveBitrateKbps !== undefined
                ? `${diagnostics.liveBitrateKbps} kbps`
                : `~${diagnostics?.targetBitrateKbps ?? (effectiveMode === 'hq' ? 128 : 32)} kbps`}
            </span>
          </div>
          <div className="diag-cell">
            <span className="diag-label">Latency</span>
            <span className="diag-value">
              {diagnostics?.rttMs !== null && diagnostics?.rttMs !== undefined ? `${diagnostics.rttMs} ms` : '—'}
            </span>
          </div>
          <div className="diag-cell">
            <span className="diag-label">Loss / Peers</span>
            <span className="diag-value">
              {diagnostics?.packetLossPct !== null && diagnostics?.packetLossPct !== undefined ? `${diagnostics.packetLossPct}%` : '0%'} • {diagnostics?.connectedPeers ?? 0}/{diagnostics?.totalPeers ?? 0}
            </span>
          </div>
        </div>
      </div>

      {/* Live Mic Input Meter */}
      <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
          <span>Live Mic Input Meter</span>
          <span style={{ color: micLevel > 0.08 ? '#34d399' : 'var(--text-muted)' }}>
            {Math.round(micLevel * 100)}%
          </span>
        </div>
        <div style={{ height: 10, borderRadius: 99, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${Math.min(100, Math.round(micLevel * 100))}%`,
              background: 'linear-gradient(90deg, #34d399, #22d3ee, #fbbf24)',
              transition: 'width 0.08s linear',
            }}
          />
        </div>
      </div>

      <div>
        <div className="field-label">Microphone Input</div>
        <select
          className="text-input"
          value={micDeviceId}
          onChange={(e) => onChange({ micDeviceId: e.target.value })}
        >
          <option value="">System Default Microphone</option>
          {mics.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `Microphone ${i + 1}`}
            </option>
          ))}
        </select>
      </div>

      <div>
        <div className="field-label">Audio Output Device</div>
        <select
          className="text-input"
          disabled={!sinkSupported}
          value={outputDeviceId}
          onChange={(e) => onChange({ outputDeviceId: e.target.value })}
        >
          <option value="">{sinkSupported ? 'System Default Speaker' : 'Output routing managed by browser/OS'}</option>
          {speakers.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `Speaker ${i + 1}`}
            </option>
          ))}
        </select>
      </div>

      {/* Independent Volume Mixers */}
      <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
          <span>Voice Volume</span>
          <span>{Math.round(voiceVolume * 100)}%</span>
        </div>
        <input type="range" min={0} max={100} value={Math.round(voiceVolume * 100)} className="range-slider" onChange={(e) => onChange({ voiceVolume: Number(e.target.value) / 100 })} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
          <span>Music Volume</span>
          <span>{Math.round(musicVolume * 100)}%</span>
        </div>
        <input type="range" min={0} max={100} value={Math.round(musicVolume * 100)} className="range-slider" onChange={(e) => onChange({ musicVolume: Number(e.target.value) / 100 })} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
          <span>Soundboard SFX Volume</span>
          <span>{Math.round(sfxVolume * 100)}%</span>
        </div>
        <input type="range" min={0} max={100} value={Math.round(sfxVolume * 100)} className="range-slider" onChange={(e) => onChange({ sfxVolume: Number(e.target.value) / 100 })} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {[
          { key: 'studioEnhancer', label: 'Studio Voice Enhancer (HQ)', desc: 'High-pass filter, vocal presence EQ & soft limiter', val: studioEnhancer },
          { key: 'musicDucking', label: 'Auto Music Ducking', desc: 'Smoothly lowers music while speakers are talking', val: musicDucking },
          { key: 'echoCancellation', label: 'Echo Cancellation', desc: 'Prevents speaker feedback loops', val: echoCancellation },
          { key: 'noiseSuppression', label: 'Noise Suppression', desc: 'Reduces fan and room background noise', val: noiseSuppression },
          { key: 'autoGainControl', label: 'Auto Gain Control', desc: 'Levels soft & loud voices automatically', val: autoGainControl },
        ].map((item) => (
          <div key={item.key} className="switch-row">
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700 }}>{item.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.desc}</div>
            </div>
            <button
              type="button"
              className={`switch-btn ${item.val ? 'on' : ''}`}
              onClick={() => onChange({ [item.key]: !item.val })}
              aria-label={`Toggle ${item.label}`}
            >
              <span className="switch-knob" />
            </button>
          </div>
        ))}
      </div>
    </ModalFrame>
  );
}

/* ---------- RULES BOARD MODAL ---------- */
export function RulesModal({
  room,
  canEdit,
  onSave,
  onClose,
}: {
  room: RoomSnapshot;
  canEdit: boolean;
  onSave: (welcomeMessage: string, rules: string[]) => void;
  onClose: () => void;
}) {
  const [welcome, setWelcome] = useState(room.welcomeMessage);
  const [rulesText, setRulesText] = useState(room.rules.join('\n'));

  return (
    <ModalFrame title="Room Rules Board" icon={<Sparkles size={17} color="#a78bfa" />} onClose={onClose}>
      <div
        style={{
          padding: 12,
          borderRadius: 14,
          background: 'rgba(139,92,246,0.14)',
          border: '1px solid rgba(167,139,250,0.3)',
          fontSize: 13,
          lineHeight: 1.5,
        }}
      >
        {room.welcomeMessage}
      </div>

      {canEdit ? (
        <>
          <div>
            <div className="field-label">Welcome Message</div>
            <textarea
              rows={2}
              className="text-input"
              maxLength={180}
              value={welcome}
              onChange={(e) => setWelcome(e.target.value)}
            />
          </div>
          <div>
            <div className="field-label">Rules (One per line)</div>
            <textarea
              rows={5}
              className="text-input"
              value={rulesText}
              onChange={(e) => setRulesText(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              onSave(
                welcome,
                rulesText.split('\n').map((l) => l.trim()).filter(Boolean),
              );
              onClose();
            }}
          >
            Save Rules Board
          </button>
        </>
      ) : (
        <ul style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
          {room.rules.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
    </ModalFrame>
  );
}

/* ---------- SEAT ACTION MODAL ---------- */
export function SeatActionModal({
  room,
  seat,
  occupant,
  me,
  onAction,
  onToggleSelfMute,
  onSendGift,
  onClose,
}: {
  room: RoomSnapshot;
  seat: SeatState;
  occupant: Participant | undefined;
  me: Participant | undefined;
  onAction: (action: Record<string, unknown>) => void;
  onToggleSelfMute: () => void;
  onSendGift: (giftId: string, count: number, targetId?: string) => void;
  onClose: () => void;
}) {
  const [moveTarget, setMoveTarget] = useState<number>(
    room.seats.find((s) => !s.occupantId && !s.locked)?.index ?? 1,
  );
  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';
  const isMeOccupant = Boolean(occupant && me && occupant.id === me.id);
  const openSeats = room.seats.filter((s) => !s.occupantId && !s.locked && s.index !== seat.index);

  return (
    <ModalFrame
      title={`Seat ${seat.index === 0 ? 'Host Throne' : `#${seat.index}`}`}
      icon={<Mic size={16} color="#34d399" />}
      onClose={onClose}
    >
      {occupant ? (
        <>
          <div className="list-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <AvatarSvg avatarId={occupant.avatarId} size={46} />
              <div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{occupant.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Role: {occupant.role.toUpperCase()} • Charm {seat.charmScore}
                </div>
              </div>
            </div>
          </div>

          {isMeOccupant ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className={me?.isSelfMuted ? 'btn-primary' : 'btn-danger'}
                onClick={() => {
                  onToggleSelfMute();
                  onClose();
                }}
              >
                {me?.isSelfMuted ? <Mic size={15} /> : <MicOff size={15} />}
                {me?.isSelfMuted ? 'Unmute Mic' : 'Mute Mic'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  onAction({ type: 'leave_seat' });
                  onClose();
                }}
              >
                <UserMinus size={15} /> Leave Seat
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-gold"
              onClick={() => {
                onSendGift('rocket', 1, occupant.id);
                onClose();
              }}
            >
              <Gift size={15} /> Send Rocket to {occupant.name}
            </button>
          )}

          {isStaff && !isMeOccupant && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    onAction({ type: 'staff_mute_seat', seatIndex: seat.index, muted: !occupant.mutedByStaff });
                    onClose();
                  }}
                >
                  {occupant.mutedByStaff ? <Mic size={14} /> : <MicOff size={14} />}
                  {occupant.mutedByStaff ? 'Unmute Seat' : 'Mute Seat'}
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    onAction({ type: 'remove_from_seat', userId: occupant.id });
                    onClose();
                  }}
                >
                  <UserMinus size={14} /> Remove Speaker
                </button>
              </div>
              {isDeputyOrOwner && openSeats.length > 0 && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <select
                    className="text-input"
                    value={moveTarget}
                    onChange={(e) => setMoveTarget(Number(e.target.value))}
                    style={{ padding: '7px 10px', fontSize: 12 }}
                  >
                    {openSeats.map((s) => (
                      <option key={s.index} value={s.index}>
                        Move to Seat {s.index === 0 ? 'Host' : s.index}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => {
                      onAction({ type: 'move_seat', userId: occupant.id, toSeatIndex: moveTarget });
                      onClose();
                    }}
                  >
                    Move
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!seat.locked ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                if (room.seatMode === 'approval' && !isStaff) {
                  onAction({ type: 'request_seat', preferredSeat: seat.index });
                } else {
                  onAction({ type: 'take_seat', seatIndex: seat.index });
                }
                onClose();
              }}
            >
              <Mic size={15} />
              {room.seatMode === 'approval' && !isStaff ? 'Request This Seat' : 'Take This Mic Seat'}
            </button>
          ) : (
            <div style={{ fontSize: 13, color: '#fda4af', textAlign: 'center', padding: 8 }}>
              This seat is locked by room staff.
            </div>
          )}

          {isDeputyOrOwner && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                onAction({ type: 'lock_seat', seatIndex: seat.index, locked: !seat.locked });
                onClose();
              }}
            >
              {seat.locked ? <Unlock size={14} /> : <Lock size={14} />}
              {seat.locked ? 'Unlock Seat' : 'Lock Seat'}
            </button>
          )}
        </div>
      )}
    </ModalFrame>
  );
}

/* ---------- DEMO / SIMULATION LAB ---------- */
export function DemoLabModal({
  room,
  autoChatEnabled,
  onToggleAutoChat,
  onAction,
  onClose,
}: {
  room: RoomSnapshot;
  autoChatEnabled: boolean;
  onToggleAutoChat: () => void;
  onAction: (action: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const botCount = Object.values(room.participants).filter((p) => p.isBot).length;

  return (
    <ModalFrame title="Demo / Simulation Lab" icon={<FlaskConical size={17} color="#22d3ee" />} onClose={onClose}>
      <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
        Test every live room interaction solo! Simulated speakers pulse on stage, join chat, trigger VIP entrances, gift combos, and red envelopes.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onAction({ type: 'spawn_bot', mode: 'speaker' })}
        >
          + Spawn Speaker
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onAction({ type: 'spawn_bot', mode: 'listener' })}
        >
          + Spawn Listener
        </button>
        <button
          type="button"
          className="btn-gold"
          onClick={() => onAction({ type: 'simulate_vip_entrance' })}
        >
          ★ VIP Entrance
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onAction({ type: 'send_gift', giftId: 'rocket', count: 10 })}
        >
          🚀 Gift Combo x10
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onAction({ type: 'drop_red_envelope', note: 'VIP Rain! Tap Claim!', totalCoins: 888, totalSlots: 5 })}
        >
          🧧 Red Envelope
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onAction({ type: 'simulate_bot_reaction' })}
        >
          🎲 Bot Reaction
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onAction({ type: 'simulate_bot_chat' })}
        >
          💬 Sample Chat
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onAction({ type: 'toggle_bot_speaking' })}
        >
          🎙 Toggle Bot Talk
        </button>
      </div>

      <div className="switch-row">
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700 }}>Auto-Chatter Simulation</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Posts lively messages every ~6s</div>
        </div>
        <button
          type="button"
          className={`switch-btn ${autoChatEnabled ? 'on' : ''}`}
          onClick={onToggleAutoChat}
          aria-label="Toggle auto chatter"
        >
          <span className="switch-knob" />
        </button>
      </div>

      <button
        type="button"
        className="btn-danger"
        disabled={botCount === 0}
        onClick={() => onAction({ type: 'clear_bots' })}
      >
        Clear Simulated Users ({botCount})
      </button>
    </ModalFrame>
  );
}

/* ---------- HERO GIFT MODAL ---------- */
export function GiftModal({
  room,
  initialTargetId,
  onSendGift,
  onClose,
}: {
  room: RoomSnapshot;
  initialTargetId?: string;
  onSendGift: (giftId: string, count: number, targetId?: string) => void;
  onClose: () => void;
}) {
  const seated = Object.values(room.participants).filter((p) => p.seatIndex !== null);
  const [targetId, setTargetId] = useState(initialTargetId || '');
  const [qty, setQty] = useState(1);

  return (
    <ModalFrame title="Send Virtual Gift" icon={<Gift size={17} color="#f472b6" />} onClose={onClose}>
      {/* Target speaker pills */}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        <button
          type="button"
          onClick={() => setTargetId('')}
          style={{
            padding: '5px 12px',
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 700,
            flexShrink: 0,
            background: !targetId ? 'linear-gradient(135deg, #ec4899, #f59e0b)' : 'rgba(255,255,255,0.06)',
            border: !targetId ? '1px solid transparent' : '1px solid rgba(255,255,255,0.12)',
            color: '#fff',
          }}
        >
          First Seated
        </button>
        {seated.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setTargetId(p.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px 4px 5px',
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 600,
              flexShrink: 0,
              background: targetId === p.id ? 'rgba(236,72,153,0.32)' : 'rgba(255,255,255,0.06)',
              border: targetId === p.id ? '1px solid rgba(244,114,182,0.7)' : '1px solid rgba(255,255,255,0.12)',
              color: '#fff',
            }}
          >
            <AvatarSvg avatarId={p.avatarId} size={20} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>

      {/* Gift Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {QUICK_GIFTS.map((g) => (
          <button
            key={g.id}
            type="button"
            className="list-card"
            style={{
              flexDirection: 'column',
              gap: 4,
              padding: '13px 6px',
              cursor: 'pointer',
              borderColor: `${g.color}44`,
              transition: 'transform 0.16s cubic-bezier(0.16,1,0.3,1), border-color 0.15s ease',
            }}
            onClick={() => {
              onSendGift(g.id, qty, targetId || undefined);
              onClose();
            }}
          >
            <span style={{ fontSize: 28, lineHeight: 1 }}>{g.emoji}</span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#fff' }}>{g.name}</span>
            <span className="tabular-nums" style={{ fontSize: 10.5, fontWeight: 700, color: '#fde047' }}>
              +{g.value * qty} Charm
            </span>
          </button>
        ))}
      </div>

      {/* Combo quantity selector */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
        <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>Combo Quantity</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {[1, 5, 10, 66].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setQty(c)}
              style={{
                padding: '5px 11px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 800,
                background: qty === c ? 'linear-gradient(135deg, #fde047, #f59e0b)' : 'rgba(255,255,255,0.08)',
                color: qty === c ? '#1c0f00' : '#fff',
              }}
            >
              ×{c}
            </button>
          ))}
        </div>
      </div>
    </ModalFrame>
  );
}

/* ---------- ROOM INFO SHEET (Copy ID, Invite, Follow, Rules, Mode & Status) ---------- */
export function RoomInfoModal({
  room,
  connStatus,
  audioModeLabel,
  isFollowed,
  copiedKey,
  onCopy,
  onToggleFollow,
  onOpenRules,
  onOpenAudio,
  onClose,
}: {
  room: RoomSnapshot;
  connStatus: ConnectionStatus;
  audioModeLabel: string;
  isFollowed: boolean;
  copiedKey: 'id' | 'url' | null;
  onCopy: (kind: 'id' | 'url') => void;
  onToggleFollow: () => void;
  onOpenRules: () => void;
  onOpenAudio: () => void;
  onClose: () => void;
}) {
  return (
    <ModalFrame title={room.title} icon={<Sparkles size={17} color="#e879f9" />} onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="meta-pill">{room.roomId}</span>
          <span className="meta-pill heat">
            <Flame size={10} /> {room.heatScore.toLocaleString()}
          </span>
          <span className="meta-pill">{room.layout}-Seat • {room.seatMode === 'free' ? 'Free Mic' : 'Queue'}</span>
        </div>
        <span
          className="meta-pill"
          style={{ color: connStatus === 'ws' ? '#6ee7b7' : connStatus === 'polling' ? '#bae6fd' : '#fde68a' }}
        >
          ● {connStatus === 'ws' ? 'Live WS' : connStatus === 'polling' ? 'Live Sync' : connStatus}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="btn-ghost" style={{ height: 42 }} onClick={() => onCopy('id')}>
          {copiedKey === 'id' ? <Check size={14} color="#34d399" /> : <Copy size={14} />}
          {copiedKey === 'id' ? 'Copied ID' : 'Copy ID'}
        </button>
        <button type="button" className="btn-primary" style={{ height: 42 }} onClick={() => onCopy('url')}>
          {copiedKey === 'url' ? <Check size={14} /> : <Link2 size={14} />}
          {copiedKey === 'url' ? 'Copied Link' : 'Share Invite'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button
          type="button"
          className={isFollowed ? 'btn-gold' : 'btn-ghost'}
          style={{ height: 40 }}
          onClick={onToggleFollow}
        >
          <Heart size={14} fill={isFollowed ? 'currentColor' : 'none'} />
          {isFollowed ? 'Following' : 'Follow Room'}
        </button>
        <button
          type="button"
          className="btn-ghost"
          style={{ height: 40, color: '#6ee7b7', borderColor: 'rgba(52,211,153,0.34)' }}
          onClick={() => {
            onClose();
            onOpenAudio();
          }}
        >
          <Radio size={14} /> {audioModeLabel}
        </button>
      </div>

      {room.eventBanner && (
        <div
          style={{
            padding: 12,
            borderRadius: 14,
            background: 'linear-gradient(135deg, rgba(168,85,247,0.18), rgba(236,72,153,0.14))',
            border: '1px solid rgba(192,132,252,0.32)',
          }}
        >
          <div style={{ fontSize: 10.5, fontWeight: 800, color: '#fde047', letterSpacing: '0.06em', marginBottom: 2 }}>
            ROOM EVENT
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>{room.eventBanner.title}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{room.eventBanner.scheduledFor}</div>
        </div>
      )}

      <div
        style={{
          padding: 12,
          borderRadius: 14,
          background: 'rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 11.5, fontWeight: 800, color: '#fde68a' }}>Room Rules Board</span>
          <button
            type="button"
            style={{ fontSize: 11, color: '#e879f9', fontWeight: 700 }}
            onClick={() => {
              onClose();
              onOpenRules();
            }}
          >
            Edit / Full View
          </button>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45, marginBottom: 8 }}>
          {room.welcomeMessage}
        </p>
        <ul style={{ paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: 'rgba(226,232,240,0.8)' }}>
          {room.rules.slice(0, 4).map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      </div>
    </ModalFrame>
  );
}
