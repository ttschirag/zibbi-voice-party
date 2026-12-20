'use client';

import { Maximize2, Mic, MicOff, PhoneOff, Radio } from 'lucide-react';
import type { Participant, RoomSnapshot } from '@/lib/types';
import { AvatarSvg } from './AvatarSvg';

interface FloatingMiniPlayerProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  audioLevels: Record<string, number>;
  onToggleMute: () => void;
  onRestore: () => void;
  onExit: () => void;
}

export function FloatingMiniPlayer({
  room,
  me,
  audioLevels,
  onToggleMute,
  onRestore,
  onExit,
}: FloatingMiniPlayerProps) {
  const isSeated = me?.seatIndex !== null && me?.seatIndex !== undefined;
  const isMuted = Boolean(me && (me.isSelfMuted || me.mutedByStaff));

  // Find who is currently speaking
  const activeSpeaker = Object.values(room.participants).find((p) => {
    if (p.seatIndex === null) return false;
    if (p.isBot && p.botSpeaking) return true;
    return (audioLevels[p.id] ?? 0) > 0.08 && !p.isSelfMuted && !p.mutedByStaff;
  });

  return (
    <div className="mini-player-dock" role="region" aria-label="Minimized voice room player">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <AvatarSvg avatarId={activeSpeaker?.avatarId ?? me?.avatarId ?? 'nova'} size={38} />
          {activeSpeaker && (
            <span
              style={{
                position: 'absolute',
                inset: -3,
                borderRadius: '50%',
                border: '2px solid #34d399',
                boxShadow: '0 0 12px rgba(52,211,153,0.7)',
              }}
            />
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160 }}>
            {room.title}
          </div>
          <div style={{ fontSize: 11, color: activeSpeaker ? '#6ee7b7' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            {activeSpeaker ? (
              <>
                <span className="eq-bars" style={{ height: 10 }}>
                  <i />
                  <i />
                  <i />
                </span>
                {activeSpeaker.name} speaking
              </>
            ) : (
              <>
                <Radio size={10} /> Audio active • {Object.keys(room.participants).length} online
              </>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {isSeated && (
          <button
            type="button"
            className="icon-btn"
            style={{
              background: isMuted ? 'rgba(225,29,72,0.32)' : 'rgba(16,185,129,0.28)',
              borderColor: isMuted ? 'rgba(251,113,133,0.6)' : 'rgba(52,211,153,0.6)',
              color: '#fff',
            }}
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
        )}
        <button
          type="button"
          className="btn-primary"
          style={{ padding: '7px 12px', fontSize: 12, borderRadius: 99 }}
          onClick={onRestore}
        >
          <Maximize2 size={13} /> Return
        </button>
        <button
          type="button"
          className="icon-btn danger"
          onClick={onExit}
          aria-label="Exit room"
        >
          <PhoneOff size={15} />
        </button>
      </div>
    </div>
  );
}
