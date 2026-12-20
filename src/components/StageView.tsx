'use client';

import { useEffect, useState } from 'react';
import { Calendar, Crown, Flame, Heart, Lock, Mic, MicOff, Plus, Swords, Trophy, X } from 'lucide-react';
import { getVipFrameStyle } from '@/lib/avatars';
import { getThemeConfig } from '@/lib/constants';
import type {
  GiftPayload,
  Participant,
  RoomSnapshot,
  SeatReactionEvent,
  SeatState,
  VipEntranceEvent,
} from '@/lib/types';
import { AvatarSvg } from './AvatarSvg';

interface StageViewProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  audioLevels: Record<string, number>;
  activeReactions: SeatReactionEvent[];
  vipBanner: VipEntranceEvent | null;
  giftBanner: GiftPayload | null;
  onSeatClick: (seat: SeatState, occupant: Participant | undefined) => void;
  onVotePk: (side: 'left' | 'right', amount: number) => void;
  onStopPk: () => void;
  onClearEventBanner: () => void;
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
  vipBanner,
  giftBanner,
  onSeatClick,
  onVotePk,
  onStopPk,
  onClearEventBanner,
}: StageViewProps) {
  const theme = getThemeConfig(room.themeId);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';

  useEffect(() => {
    if (!room.pkBattle?.active) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(iv);
  }, [room.pkBattle?.active]);

  const pkRemainingSec = room.pkBattle?.active ? Math.max(0, Math.ceil((room.pkBattle.endsAt - nowMs) / 1000)) : 0;
  const totalPk = (room.pkBattle?.leftScore ?? 0) + (room.pkBattle?.rightScore ?? 0);
  const leftPct = totalPk === 0 ? 50 : Math.max(8, Math.min(92, Math.round(((room.pkBattle?.leftScore ?? 0) / totalPk) * 100)));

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
                  <div
                    className="speak-wave-ring"
                    style={{
                      transform: `scale(${1 + level * 0.14})`,
                      opacity: Math.min(1, 0.45 + level * 0.7),
                    }}
                  />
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
                  background: frameStyle?.border,
                  boxShadow: isMe
                    ? `0 0 20px rgba(34, 211, 238, 0.55), ${frameStyle?.glow ?? ''}`
                    : frameStyle?.glow,
                }}
              >
                <div className="seat-frame-inner">
                  <AvatarSvg avatarId={occupant.avatarId} fluid />
                </div>
              </div>
              <div className={`seat-mic-badge ${isMuted ? 'muted' : 'live'}`}>
                {isMuted ? <MicOff size={12} strokeWidth={2.5} /> : <Mic size={12} strokeWidth={2.5} />}
              </div>
            </>
          ) : (
            <div
              className={`seat-empty-circle ${seat.locked ? 'locked' : variant === 'throne' ? 'throne-empty' : ''}`}
            >
              {seat.locked ? (
                <Lock size={variant === 'throne' || variant === 'couple' ? 24 : 19} />
              ) : variant === 'throne' ? (
                <Crown size={26} />
              ) : (
                <Plus size={variant === 'couple' ? 26 : 22} />
              )}
            </div>
          )}
        </div>

        <div className="seat-name" style={{ color: isMe ? '#67e8f9' : occupant ? 'var(--text-primary)' : 'var(--text-muted)' }}>
          {occupant
            ? `${occupant.name}${isMe ? ' (You)' : ''}`
            : seat.locked
              ? 'Locked'
              : variant === 'throne' || seat.index === 0
                ? 'Host Throne'
                : room.seatMode === 'approval'
                  ? 'Request'
                  : `Seat ${seat.index}`}
        </div>

        {occupant ? (
          <div className="seat-charm">
            <Flame size={9} /> {seat.charmScore}
          </div>
        ) : (
          <div className="seat-number-tag">{seat.index === 0 ? 'HOST' : `#${seat.index}`}</div>
        )}
      </div>
    );
  };

  // Drive bot animation smoothness even when no PK battle is active
  useEffect(() => {
    const hasSpeakingBot = Object.values(room.participants).some((p) => p.isBot && p.botSpeaking && p.seatIndex !== null);
    if (!hasSpeakingBot || room.pkBattle?.active) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 180);
    return () => window.clearInterval(iv);
  }, [room.participants, room.pkBattle?.active]);

  const throneSeat = room.seats[0];
  const guestSeats = room.seats.slice(1);

  return (
    <section className="stage-card glass-panel" aria-label="Voice Stage">
      <div className="stage-spotlight" style={{ background: theme.stageGlow }} />

      {/* Top anchored banners: Scheduled Event & PK Battle */}
      <div style={{ position: 'relative', zIndex: 4, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {room.eventBanner && (
          <div className="status-banner event">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <Calendar size={14} color="#fde047" style={{ flexShrink: 0 }} />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <strong>{room.eventBanner.title}</strong> • {room.eventBanner.scheduledFor}
              </span>
            </div>
            {isDeputyOrOwner && (
              <button
                type="button"
                onClick={onClearEventBanner}
                aria-label="Remove event banner"
                style={{ color: 'rgba(255,255,255,0.75)', display: 'grid', placeItems: 'center', flexShrink: 0 }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}

        {room.pkBattle && (
          <div className="pk-battle-bar" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#fbcfe8' }}>
                <Swords size={13} /> {room.pkBattle.leftLabel}: {room.pkBattle.leftScore}
              </span>
              <span style={{ color: '#fde047', fontFamily: 'var(--font-head)' }}>
                {room.pkBattle.active ? `${pkRemainingSec}s` : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Trophy size={12} />{' '}
                    {room.pkBattle.winner === 'tie'
                      ? 'DRAW!'
                      : `${room.pkBattle.winner === 'left' ? room.pkBattle.leftLabel : room.pkBattle.rightLabel} WINS`}
                  </span>
                )}
              </span>
              <span style={{ color: '#bae6fd' }}>
                {room.pkBattle.rightScore}: {room.pkBattle.rightLabel}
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
                    style={{ padding: '3px 9px', fontSize: 11, color: '#fbcfe8', borderColor: 'rgba(244,114,182,0.4)' }}
                    onClick={() => onVotePk('left', 25)}
                  >
                    +25 {room.pkBattle.leftLabel}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ padding: '3px 9px', fontSize: 11, color: '#bae6fd', borderColor: 'rgba(56,189,248,0.4)' }}
                    onClick={() => onVotePk('right', 25)}
                  >
                    +25 {room.pkBattle.rightLabel}
                  </button>
                </>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>PK session ended</span>
              )}
              {isDeputyOrOwner && (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={onStopPk}
                >
                  End PK
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Centered Stage Seat Grid */}
      <div className="stage-seats-center">
        {room.layout === 2 ? (
          <div className="seats-grid-2">
            {room.seats[0] && renderSeat(room.seats[0], 'couple')}
            <div className="couple-bond-arc">
              <Heart size={20} color="#f472b6" fill="#f472b6" />
              <div className="couple-bond-line" />
              <span style={{ fontSize: 9.5, fontWeight: 800, color: '#fde68a', letterSpacing: '0.08em' }}>DUO MODE</span>
            </div>
            {room.seats[1] && renderSeat(room.seats[1], 'couple')}
          </div>
        ) : (
          <>
            <div className="host-throne-row">{throneSeat && renderSeat(throneSeat, 'throne')}</div>
            <div className={room.layout === 12 ? 'seats-grid-12' : 'seats-grid-9'}>
              {guestSeats.map((s) => renderSeat(s, 'guest'))}
            </div>
          </>
        )}
      </div>

      {/* Non-overlapping Floating Banner Tray for VIP Entrance & Gift Combos */}
      {(vipBanner || giftBanner) && (
        <div className="stage-floating-banners">
          {vipBanner && (
            <div className="vip-entrance-banner" key={vipBanner.id}>
              <AvatarSvg avatarId={vipBanner.avatarId} size={32} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: '#fef08a', letterSpacing: '0.08em' }}>
                  ★ {vipBanner.role !== 'member' ? vipBanner.role.toUpperCase() : `VIP ${vipBanner.vipLevel}`} ENTRANCE
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {vipBanner.userName} joined the party lounge!
                </div>
              </div>
            </div>
          )}
          {giftBanner && (
            <div className="gift-combo-banner" key={giftBanner.id}>
              <span style={{ fontSize: 22, lineHeight: 1 }}>{giftBanner.emoji}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 9.5, fontWeight: 800, color: '#fbcfe8', letterSpacing: '0.06em' }}>
                  GIFT COMBO • +{giftBanner.value} CHARM
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {giftBanner.senderName} sent {giftBanner.name}{' '}
                  <span style={{ color: '#fde047', fontSize: 13.5 }}>x{giftBanner.count}</span> → {giftBanner.targetName}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Subtle Room Mode Footer inside Stage */}
      <div
        style={{
          marginTop: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          flexWrap: 'wrap',
          position: 'relative',
          zIndex: 2,
        }}
      >
        <span className="meta-pill">
          {room.seatMode === 'free' ? 'Free-Mic Mode' : `Approval Queue (${room.seatQueue.length})`}
        </span>
        <span className="meta-pill">{room.layout}-Seat Stage</span>
        <span className="meta-pill">
          {me?.seatIndex !== null && me?.seatIndex !== undefined
            ? `You are on Seat ${me.seatIndex === 0 ? 'Host' : me.seatIndex}`
            : 'Listening silently'}
        </span>
      </div>
    </section>
  );
}
