'use client';

import { Maximize2, Mic, MicOff, Radio, X } from 'lucide-react';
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

  const activeSpeaker = Object.values(room.participants).find((p) => {
    if (p.seatIndex === null) return false;
    if (p.isBot && p.botSpeaking) return true;
    return (audioLevels[p.id] ?? 0) > 0.08 && !p.isSelfMuted && !p.mutedByStaff;
  });

  return (
    <div className="mini-player-dock" role="region" aria-label="Minimized voice room player">
      <button
        type="button"
        onClick={onRestore}
        style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, textAlign: 'left' }}
      >
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <AvatarSvg avatarId={activeSpeaker?.avatarId ?? me?.avatarId ?? 'nova'} size={38} />
          <span
            style={{
              position: 'absolute',
              bottom: -1,
              right: -1,
              width: 11,
              height: 11,
              borderRadius: '50%',
              background: '#10b981',
              border: '2px solid #121024',
              boxShadow: activeSpeaker ? '0 0 10px rgba(52,211,153,0.9)' : undefined,
            }}
          />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--font-head)', fontSize: 12.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 165 }}>
            {room.title}
          </div>
          <div style={{ fontSize: 10.5, color: activeSpeaker ? '#6ee7b7' : 'rgba(110,231,183,0.85)', display: 'flex', alignItems: 'center', gap: 4 }}>
            {activeSpeaker ? (
              <>
                <span className="eq-bars" style={{ height: 9 }}>
                  <i /><i /><i />
                </span>
                {activeSpeaker.name} live
              </>
            ) : (
              <>
                <Radio size={9} /> Audio active • Tap to return
              </>
            )}
          </div>
        </div>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {isSeated && (
          <button
            type="button"
            className="icon-btn"
            style={{
              width: 34,
              height: 34,
              background: isMuted ? 'rgba(244,63,94,0.28)' : '#10b981',
              borderColor: isMuted ? 'rgba(251,113,133,0.55)' : 'transparent',
              color: isMuted ? '#ffe4e6' : '#022c22',
            }}
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMuted ? <MicOff size={15} /> : <Mic size={15} />}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          style={{ width: 34, height: 34 }}
          onClick={onRestore}
          aria-label="Return to room"
          title="Return to room"
        >
          <Maximize2 size={14} />
        </button>
        <button
          type="button"
          className="icon-btn danger"
          style={{ width: 34, height: 34 }}
          onClick={onExit}
          aria-label="Exit room"
          title="Exit room"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
