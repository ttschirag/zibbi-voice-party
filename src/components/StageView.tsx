'use client';

import { useEffect, useState } from 'react';
import { Calendar, Crown, Flame, Heart, Lock, Mic, MicOff, Music, Plus, Swords, Trophy } from 'lucide-react';
import { getVipFrameStyle } from '@/lib/avatars';
import { getThemeConfig } from '@/lib/constants';
import type {
  Participant,
  RoomSnapshot,
  SeatReactionEvent,
  SeatState,
} from '@/lib/types';
import { AvatarSvg } from './AvatarSvg';

interface StageViewProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  audioLevels: Record<string, number>;
  activeReactions: SeatReactionEvent[];
  onSeatClick: (seat: SeatState, occupant: Participant | undefined) => void;
  onVotePk: (side: 'left' | 'right', amount: number) => void;
  onStopPk: () => void;
  onOpenMusic: () => void;
  onOpenInfo: () => void;
}

const REACTION_EMOJI: Record<string, string> = {
  heart: '❤️',
  fire: '🔥',
  laugh: '😂',
  clap: '👏',
  crown: '👑',
};

const RPS_EMOJI: Record<string, string> = {
  Rock: '✊',
  Paper: '✋',
  Scissors: '✌️',
};

function ReactionOverlay({ reaction }: { reaction: SeatReactionEvent }) {
  const [phase, setPhase] = useState<'rolling' | 'done'>(
    reaction.kind === 'dice' || reaction.kind === 'coin' || reaction.kind === 'rps' ? 'rolling' : 'done',
  );
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (phase !== 'rolling') return;
    const iv = window.setInterval(() => setTick((t) => t + 1), 110);
    const done = window.setTimeout(() => {
      window.clearInterval(iv);
      setPhase('done');
    }, 850);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(done);
    };
  }, [phase]);

  let label = REACTION_EMOJI[reaction.kind] ?? '✨';
  if (reaction.kind === 'dice') {
    const faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    const num = Number(reaction.result || '1');
    label = phase === 'rolling' ? `${faces[tick % 6]} ...` : `🎲 ${faces[(num - 1) % 6]} ${num}`;
  } else if (reaction.kind === 'coin') {
    label = phase === 'rolling' ? (tick % 2 === 0 ? '🪙 ...' : '✨ ...') : `🪙 ${reaction.result}`;
  } else if (reaction.kind === 'rps') {
    const opts = ['✊', '✋', '✌️'];
    label = phase === 'rolling' ? opts[tick % 3] : `${RPS_EMOJI[reaction.result || 'Rock'] || '✊'} ${reaction.result}`;
  }

  return (
    <div className="seat-reaction-pop">
      <div className="seat-reaction-bubble">{label}</div>
    </div>
  );
}

export function StageView({
  room,
  me,
  audioLevels,
  activeReactions,
  onSeatClick,
  onVotePk,
  onStopPk,
  onOpenMusic,
  onOpenInfo,
}: StageViewProps) {
  const theme = getThemeConfig(room.themeId);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';

  useEffect(() => {
    if (!room.pkBattle?.active) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(iv);
  }, [room.pkBattle?.active]);

  useEffect(() => {
    const hasSpeakingBot = Object.values(room.participants).some((p) => p.isBot && p.botSpeaking && p.seatIndex !== null);
    if (!hasSpeakingBot || room.pkBattle?.active) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 180);
    return () => window.clearInterval(iv);
  }, [room.participants, room.pkBattle?.active]);

  const pkRemainingSec = room.pkBattle?.active ? Math.max(0, Math.ceil((room.pkBattle.endsAt - nowMs) / 1000)) : 0;
  const totalPk = (room.pkBattle?.leftScore ?? 0) + (room.pkBattle?.rightScore ?? 0);
  const leftPct = totalPk === 0 ? 50 : Math.max(8, Math.min(92, Math.round(((room.pkBattle?.leftScore ?? 0) / totalPk) * 100)));

  const shortTrack = room.music.trackTitle.split(' ').slice(0, 2).join(' ');
  const shortEvent = room.eventBanner ? room.eventBanner.title.split(' ').slice(0, 2).join(' ') : 'Rules';

  const renderSeat = (seat: SeatState, variant: 'throne' | 'guest' | 'couple') => {
    const occupant = seat.occupantId ? room.participants[seat.occupantId] : undefined;
    const level = occupant
      ? occupant.isBot && occupant.botSpeaking && !occupant.mutedByStaff && !occupant.isSelfMuted
        ? 0.55 + ((Math.sin(nowMs / 250 + seat.index * 2) + 1) / 2) * 0.4
        : audioLevels[occupant.id] ?? 0
      : 0;
    const isMuted = Boolean(occupant && (occupant.isSelfMuted || occupant.mutedByStaff || seat.mutedByStaff));
    const isSpeaking = Boolean(occupant && !isMuted && level > 0.08);
    const isMe = Boolean(occupant && me && occupant.id === me.id);
    const frameStyle = occupant ? getVipFrameStyle(occupant.vipLevel, occupant.role) : null;
    const isVipUser = Boolean(occupant && (occupant.vipLevel >= 3 || occupant.role === 'owner'));
    const seatReactions = activeReactions.filter((r) => r.seatIndex === seat.index);

    return (
      <div
        key={seat.index}
        role="button"
        tabIndex={0}
        id={`seat-tile-${seat.index}`}
        className={`seat-tile ${variant === 'throne' ? 'throne' : variant === 'couple' ? 'couple' : ''}`}
        onClick={() => onSeatClick(seat, occupant)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSeatClick(seat, occupant);
          }
        }}
        aria-label={
          occupant
            ? `Seat ${seat.index === 0 ? 'Host' : seat.index}: ${occupant.name}${isMuted ? ', muted' : isSpeaking ? ', speaking' : ''}`
            : seat.locked
              ? `Seat ${seat.index === 0 ? 'Host' : seat.index}: Locked`
              : `Seat ${seat.index === 0 ? 'Host' : seat.index}: Open`
        }
      >
        {seatReactions.map((rx) => (
          <ReactionOverlay key={rx.id} reaction={rx} />
        ))}

        <div className="seat-avatar-wrap">
          {occupant ? (
            <>
              {isSpeaking && (
                <>
                  <div className="speak-wave-ring" />
                  <div className="speak-wave-ring-2" />
                </>
              )}
              {frameStyle?.label && (
                <div
                  className="seat-role-pill"
                  style={{
                    background: frameStyle.badgeBg,
                    color: frameStyle.badgeText,
                  }}
                >
                  {frameStyle.label}
                </div>
              )}
              <div
                className="seat-frame-ring"
                style={{
                  background: isVipUser ? 'conic-gradient(from 0deg, #fde047, #f59e0b, #ec4899, #a855f7, #fde047)' : frameStyle?.border,
                  boxShadow: isMe
                    ? `0 0 22px rgba(56, 189, 248, 0.55), ${frameStyle?.glow ?? ''}`
                    : frameStyle?.glow,
                }}
              >
                <div className="seat-frame-inner">
                  <AvatarSvg avatarId={occupant.avatarId} fluid />
                </div>
              </div>
              <div className={`seat-mic-badge ${isMuted ? 'muted' : 'live'}`}>
                {isMuted ? <MicOff size={10} strokeWidth={2.5} /> : <Mic size={10} strokeWidth={2.5} />}
              </div>
            </>
          ) : (
            <>
              <div
                className={`seat-empty-circle ${seat.locked ? 'locked' : variant === 'throne' ? 'throne-empty' : ''}`}
              >
                {seat.locked ? (
                  <Lock size={variant === 'throne' || variant === 'couple' ? 20 : 15} />
                ) : variant === 'throne' ? (
                  <Crown size={22} />
                ) : (
                  <Plus size={variant === 'couple' ? 22 : 18} />
                )}
              </div>
              {variant !== 'throne' && (
                <span className="seat-corner-num">{seat.index}</span>
              )}
            </>
          )}
        </div>

        <div
          className={`seat-name ${!occupant ? 'empty' : ''} ${isMe ? 'is-me' : ''} ${isVipUser && !isMe ? 'vip-text' : ''}`}
        >
          {occupant
            ? occupant.name
            : seat.locked
              ? 'Locked'
              : variant === 'throne' || seat.index === 0
                ? 'Host'
                : room.seatMode === 'approval'
                  ? 'Ask'
                  : 'Join'}
        </div>

        {occupant && seat.charmScore > 0 && (
          <div className="seat-charm">
            <Flame size={9} /> {seat.charmScore}
          </div>
        )}
      </div>
    );
  };

  const throneSeat = room.seats[0];
  const guestSeats = room.seats.slice(1);

  return (
    <section className="stage-canvas" aria-label="Voice Stage">
      {/* PK Battle Tug-of-War Bar (only when active) */}
      {room.pkBattle && (
        <div className="pk-battle-bar">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, fontWeight: 800 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#f5d0fe' }} className="tabular-nums">
              <Swords size={12} /> {room.pkBattle.leftLabel} {room.pkBattle.leftScore}
            </span>
            <span
              className="tabular-nums"
              style={{
                padding: '1px 8px',
                borderRadius: 99,
                background: 'rgba(0,0,0,0.45)',
                border: '1px solid rgba(255,255,255,0.14)',
                color: '#fde047',
                fontSize: 10.5,
              }}
            >
              {room.pkBattle.active ? (
                `${Math.floor(pkRemainingSec / 60)}:${String(pkRemainingSec % 60).padStart(2, '0')}`
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Trophy size={10} />{' '}
                  {room.pkBattle.winner === 'tie'
                    ? 'DRAW'
                    : `${room.pkBattle.winner === 'left' ? room.pkBattle.leftLabel : room.pkBattle.rightLabel} WIN`}
                </span>
              )}
            </span>
            <span style={{ color: '#fde68a' }} className="tabular-nums">
              {room.pkBattle.rightScore} {room.pkBattle.rightLabel}
            </span>
          </div>
          <div className="pk-track">
            <div className="pk-fill-left" style={{ width: `${leftPct}%` }} />
            <div className="pk-fill-right" style={{ width: `${100 - leftPct}%` }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            {room.pkBattle.active ? (
              <>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '2px 8px', fontSize: 10.5, color: '#f5d0fe', borderColor: 'rgba(232,121,249,0.35)' }}
                  onClick={() => onVotePk('left', 25)}
                >
                  +25 Left
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '2px 8px', fontSize: 10.5, color: '#fde68a', borderColor: 'rgba(251,191,36,0.35)' }}
                  onClick={() => onVotePk('right', 25)}
                >
                  +25 Right
                </button>
              </>
            ) : (
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>PK finished</span>
            )}
            {isDeputyOrOwner && (
              <button type="button" className="btn-ghost" style={{ padding: '2px 8px', fontSize: 10.5 }} onClick={onStopPk}>
                End
              </button>
            )}
          </div>
        </div>
      )}

      {/* Stage Layout */}
      {room.layout === 2 ? (
        <div className="seats-grid-2">
          <div className="stage-host-spotlight" style={{ background: theme.stageGlow }} />
          {room.seats[0] && renderSeat(room.seats[0], 'couple')}
          <div className="couple-bond-arc">
            <Heart size={20} color="#f472b6" fill="#f472b6" />
            <div className="couple-bond-line" />
            <span style={{ fontSize: 9.5, fontWeight: 800, color: '#fde68a', letterSpacing: '0.07em' }}>DUO</span>
          </div>
          {room.seats[1] && renderSeat(room.seats[1], 'couple')}
        </div>
      ) : (
        <>
          <div className="host-throne-row">
            <div className="stage-host-spotlight" style={{ background: theme.stageGlow }} />

            {/* Mobile Left Floating Micro-Chip: Music */}
            <button
              type="button"
              className="stage-flank-chip left glass-pill"
              onClick={onOpenMusic}
              aria-label="Open room music"
            >
              <Music size={11} color="#f0abfc" className={room.music.isPlaying ? 'spin-note' : undefined} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {room.music.isPlaying ? shortTrack : 'Music'}
              </span>
            </button>

            {throneSeat && renderSeat(throneSeat, 'throne')}

            {/* Mobile Right Floating Micro-Chip: Event / Rules */}
            <button
              type="button"
              className="stage-flank-chip right glass-pill"
              onClick={onOpenInfo}
              aria-label="Open room info and rules"
            >
              <Calendar size={11} color="#fde047" />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortEvent}</span>
            </button>
          </div>

          <div className={room.layout === 12 ? 'seats-grid-12' : 'seats-grid-9'}>
            {guestSeats.map((s) => renderSeat(s, 'guest'))}
          </div>
        </>
      )}
    </section>
  );
}
