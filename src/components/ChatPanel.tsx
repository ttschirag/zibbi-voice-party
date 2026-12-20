'use client';

import { useEffect, useRef, useState } from 'react';
import { Gift, Send, Smile, Trash2, VolumeX } from 'lucide-react';
import { PARTY_STICKERS, QUICK_GIFTS } from '@/lib/constants';
import { getVipFrameStyle } from '@/lib/avatars';
import type { ChatMessage, Participant, RoomSnapshot } from '@/lib/types';
import { AvatarSvg } from './AvatarSvg';

interface ChatPanelProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  clearedBeforeTs: number;
  slowModeLeftSec: number;
  compact?: boolean;
  onClearLocal: () => void;
  onSendChat: (text: string) => void;
  onSendSticker: (stickerId: string) => void;
  onSendGift: (giftId: string, count: number, targetId?: string) => void;
  onDropEnvelope: (note: string, totalCoins: number, totalSlots: number) => void;
  onClaimEnvelope: (envelopeId: string) => void;
  prefillMention?: { name: string; ts: number } | null;
}

export function ChatPanel({
  room,
  me,
  clearedBeforeTs,
  slowModeLeftSec,
  compact = false,
  onClearLocal,
  onSendChat,
  onSendSticker,
  onSendGift,
  onDropEnvelope,
  onClaimEnvelope,
  prefillMention,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [showStickers, setShowStickers] = useState(false);
  const [showGifts, setShowGifts] = useState(false);
  const [giftCount, setGiftCount] = useState(1);
  const [giftTargetId, setGiftTargetId] = useState<string>('');
  const streamRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const chatDisabled = Boolean(room.textChatMuted && !isStaff);
  const visibleMessages = room.chat.filter((m) => m.timestamp > clearedBeforeTs);
  const seatedParticipants = Object.values(room.participants).filter((p) => p.seatIndex !== null);

  useEffect(() => {
    if (prefillMention?.name) {
      setText((prev) => (prev.includes(`@${prefillMention.name}`) ? prev : `${prev}${prev ? ' ' : ''}@${prefillMention.name} `));
      inputRef.current?.focus();
    }
  }, [prefillMention]);

  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [visibleMessages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || chatDisabled || slowModeLeftSec > 0) return;
    onSendChat(clean);
    setText('');
  };

  const renderMessageText = (msg: ChatMessage) => {
    const parts = msg.text.split(/(@[A-Za-z0-9_.-]+)/g);
    return parts.map((part, i) => {
      if (part.startsWith('@')) {
        const isMeMention = me && part.slice(1).toLowerCase() === me.name.toLowerCase();
        return (
          <span
            key={i}
            className="mention-tag"
            style={
              isMeMention
                ? { background: 'rgba(251, 191, 36, 0.35)', color: '#fef9c3', border: '1px solid rgba(253,224,71,0.6)' }
                : undefined
            }
          >
            {part}
          </span>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Top tiny chat utilities */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: compact ? '5px 9px' : '7px 12px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          fontSize: 11,
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>Live Chat</span>
          {room.slowModeSec > 0 && (
            <span className="meta-pill" style={{ fontSize: 10, padding: '1px 6px', color: '#fde68a' }}>
              Slow {room.slowModeSec}s
            </span>
          )}
          {room.textChatMuted && (
            <span className="meta-pill" style={{ fontSize: 10, padding: '1px 6px', color: '#fda4af' }}>
              <VolumeX size={9} /> Muted
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '2px 7px', fontSize: 10.5 }}
            onClick={() => onDropEnvelope('Party Lucky Coins!', 500, 5)}
            title="Drop Red Envelope"
          >
            🧧 Drop
          </button>
          <button
            type="button"
            onClick={onClearLocal}
            title="Clear my local chat view"
            style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5 }}
          >
            <Trash2 size={11} /> Clear
          </button>
        </div>
      </div>

      {/* Chat Stream */}
      <div ref={streamRef} className="chat-stream">
        {visibleMessages.length === 0 ? (
          <div style={{ margin: 'auto', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
            Chat cleared locally. New messages appear here.
          </div>
        ) : (
          visibleMessages.map((msg) => {
            if (msg.kind === 'system') {
              return (
                <div key={msg.id} className="chat-row system">
                  <div className="chat-system-pill">{msg.text}</div>
                </div>
              );
            }

            if (msg.kind === 'join') {
              return (
                <div key={msg.id} className="chat-row system">
                  <div
                    className="chat-system-pill"
                    style={
                      msg.senderVipLevel >= 2 || msg.senderRole !== 'member'
                        ? { borderColor: 'rgba(251,191,36,0.45)', color: '#fef08a', background: 'rgba(245,158,11,0.12)' }
                        : undefined
                    }
                  >
                    <strong>{msg.senderName}</strong> {msg.text}
                  </div>
                </div>
              );
            }

            if (msg.kind === 'gift' && msg.gift) {
              return (
                <div key={msg.id} className="chat-gift-card">
                  <span style={{ fontSize: 22 }}>{msg.gift.emoji}</span>
                  <div>
                    <strong style={{ color: '#fde68a' }}>{msg.gift.senderName}</strong> sent{' '}
                    <strong>{msg.gift.name}</strong>{' '}
                    <span style={{ color: '#f9a8d4', fontWeight: 800 }}>x{msg.gift.count}</span> to{' '}
                    <strong style={{ color: '#67e8f9' }}>{msg.gift.targetName}</strong>
                  </div>
                </div>
              );
            }

            if (msg.kind === 'red_envelope' && msg.envelope) {
              const env = msg.envelope;
              const alreadyClaimed = Boolean(me && env.claims.some((c) => c.userId === me.id));
              const isEmpty = env.claims.length >= env.totalSlots;
              return (
                <div key={msg.id} className="chat-envelope-card">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: '#fef08a', letterSpacing: '0.04em' }}>
                      🧧 RED ENVELOPE • {env.senderName}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>{env.note}</div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)' }}>
                      {env.claims.length}/{env.totalSlots} claimed • {env.totalCoins} coins
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-gold"
                    disabled={alreadyClaimed || isEmpty}
                    style={{ padding: '7px 12px', fontSize: 12, flexShrink: 0 }}
                    onClick={() => onClaimEnvelope(env.id)}
                  >
                    {alreadyClaimed ? 'Claimed' : isEmpty ? 'Empty' : 'Claim'}
                  </button>
                </div>
              );
            }

            const frame = getVipFrameStyle(msg.senderVipLevel, msg.senderRole);
            const sticker = msg.kind === 'sticker' ? PARTY_STICKERS.find((s) => s.id === msg.stickerId) : null;
            const bubbleClass =
              msg.senderRole === 'owner'
                ? 'chat-bubble host'
                : msg.senderVipLevel >= 2 || msg.senderRole !== 'member'
                  ? 'chat-bubble vip'
                  : 'chat-bubble';

            return (
              <div key={msg.id} className="chat-row">
                <AvatarSvg avatarId={msg.senderAvatarId} size={compact ? 26 : 30} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="chat-sender-line">
                    {frame.label && (
                      <span className="role-chip" style={{ background: frame.badgeBg, color: frame.badgeText }}>
                        {frame.label}
                      </span>
                    )}
                    <button
                      type="button"
                      className="chat-sender-btn"
                      onClick={() => {
                        setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${msg.senderName} `);
                        inputRef.current?.focus();
                      }}
                      title={`Tap to mention @${msg.senderName}`}
                    >
                      {msg.senderName}
                    </button>
                  </div>
                  {sticker ? (
                    <div
                      className="sticker-tile"
                      style={{ width: 92, padding: '10px 6px', background: sticker.bg }}
                    >
                      <span className={`stk-${sticker.anim}`} style={{ fontSize: 32, lineHeight: 1 }}>
                        {sticker.emoji}
                      </span>
                      <span>{sticker.label}</span>
                    </div>
                  ) : (
                    <div className={bubbleClass}>{renderMessageText(msg)}</div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Sticker Picker Drawer */}
      {showStickers && (
        <div
          style={{
            padding: 8,
            borderTop: '1px solid var(--border-glass)',
            background: 'rgba(13, 8, 32, 0.96)',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 6,
            maxHeight: 180,
            overflowY: 'auto',
          }}
        >
          {PARTY_STICKERS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="sticker-tile"
              style={{ background: s.bg }}
              onClick={() => {
                onSendSticker(s.id);
                setShowStickers(false);
              }}
            >
              <span className={`stk-${s.anim}`} style={{ fontSize: 22 }}>
                {s.emoji}
              </span>
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Quick Gift Picker Drawer */}
      {showGifts && (
        <div
          style={{
            padding: '10px 10px 8px',
            borderTop: '1px solid var(--border-glass)',
            background: 'rgba(13, 8, 32, 0.96)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <select
              className="text-input"
              style={{ padding: '5px 8px', fontSize: 12 }}
              value={giftTargetId}
              onChange={(e) => setGiftTargetId(e.target.value)}
            >
              <option value="">To: First Seated Speaker</option>
              {seatedParticipants.map((p) => (
                <option key={p.id} value={p.id}>
                  Seat {p.seatIndex === 0 ? 'Host' : p.seatIndex}: {p.name}
                </option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: 4 }}>
              {[1, 5, 10].map((c) => (
                <button
                  key={c}
                  type="button"
                  className="btn-ghost"
                  style={{
                    padding: '4px 8px',
                    fontSize: 11,
                    borderColor: giftCount === c ? 'var(--gold)' : undefined,
                    color: giftCount === c ? '#fde047' : undefined,
                  }}
                  onClick={() => setGiftCount(c)}
                >
                  x{c}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
            {QUICK_GIFTS.map((g) => (
              <button
                key={g.id}
                type="button"
                className="glass-chip"
                style={{
                  borderRadius: 12,
                  padding: '6px 2px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  fontSize: 10,
                }}
                onClick={() => {
                  onSendGift(g.id, giftCount, giftTargetId || undefined);
                  setShowGifts(false);
                }}
              >
                <span style={{ fontSize: 20 }}>{g.emoji}</span>
                <span style={{ fontWeight: 700, color: '#fde68a' }}>{g.value * giftCount}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSubmit} className="chat-composer">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className={`icon-btn ${showStickers ? 'active' : ''}`}
            style={{ width: 34, height: 34, flexShrink: 0 }}
            onClick={() => {
              setShowStickers((v) => !v);
              setShowGifts(false);
            }}
            aria-label="Animated stickers"
          >
            <Smile size={17} />
          </button>
          <button
            type="button"
            className={`icon-btn ${showGifts ? 'gold-active' : ''}`}
            style={{ width: 34, height: 34, flexShrink: 0 }}
            onClick={() => {
              setShowGifts((v) => !v);
              setShowStickers(false);
            }}
            aria-label="Send quick gift"
          >
            <Gift size={16} />
          </button>
          <input
            ref={inputRef}
            type="text"
            className="text-input"
            maxLength={280}
            disabled={chatDisabled}
            placeholder={
              chatDisabled
                ? 'Host muted listener chat'
                : slowModeLeftSec > 0
                  ? `Slow mode: wait ${slowModeLeftSec}s...`
                  : 'Say something or @mention...'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ padding: '8px 11px', fontSize: 13 }}
          />
          <button
            type="submit"
            className="btn-primary"
            disabled={chatDisabled || slowModeLeftSec > 0 || !text.trim()}
            style={{ height: 34, width: 42, padding: 0, flexShrink: 0, borderRadius: 11 }}
            aria-label="Send message"
          >
            {slowModeLeftSec > 0 ? <span style={{ fontSize: 11 }}>{slowModeLeftSec}</span> : <Send size={15} />}
          </button>
        </div>
      </form>
    </div>
  );
}
