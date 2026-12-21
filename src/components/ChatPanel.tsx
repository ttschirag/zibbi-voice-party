'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Gift, Send, Smile, Trash2, X } from 'lucide-react';
import { PARTY_STICKERS } from '@/lib/constants';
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
  onOpenGiftModal: () => void;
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
  onOpenGiftModal,
  onDropEnvelope,
  onClaimEnvelope,
  prefillMention,
}: ChatPanelProps) {
  const [text, setText] = useState('');
  const [showStickers, setShowStickers] = useState(false);
  const [dismissedWelcome, setDismissedWelcome] = useState(false);
  const [showNewPill, setShowNewPill] = useState(false);
  const streamRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);

  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const chatDisabled = Boolean(room.textChatMuted && !isStaff);
  const visibleMessages = useMemo(
    () => room.chat.filter((m) => m.timestamp > clearedBeforeTs),
    [room.chat, clearedBeforeTs],
  );

  // @mention autocomplete matches
  const mentionQuery = useMemo(() => {
    const m = text.match(/(?:^|\s)@([A-Za-z0-9_.-]*)$/);
    return m ? m[1].toLowerCase() : null;
  }, [text]);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    return Object.values(room.participants)
      .filter((p) => p.id !== me?.id && p.name.toLowerCase().includes(mentionQuery))
      .slice(0, 5);
  }, [me?.id, mentionQuery, room.participants]);

  useEffect(() => {
    if (prefillMention?.name) {
      setText((prev) => (prev.includes(`@${prefillMention.name}`) ? prev : `${prev}${prev ? ' ' : ''}@${prefillMention.name} `));
      inputRef.current?.focus();
    }
  }, [prefillMention]);

  const handleScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distance < 80;
    if (isNearBottomRef.current) setShowNewPill(false);
  };

  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      setShowNewPill(true);
    }
  }, [visibleMessages.length]);

  const scrollToBottom = () => {
    const el = streamRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    isNearBottomRef.current = true;
    setShowNewPill(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || chatDisabled || slowModeLeftSec > 0) return;
    onSendChat(clean);
    setText('');
    isNearBottomRef.current = true;
  };

  const applyMention = (name: string) => {
    setText((prev) => prev.replace(/(?:^|\s)@[A-Za-z0-9_.-]*$/, (match) => `${match.startsWith(' ') ? ' ' : ''}@${name} `));
    inputRef.current?.focus();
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
                ? { background: 'rgba(251, 191, 36, 0.34)', color: '#fef9c3', border: '1px solid rgba(253,224,71,0.55)' }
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, position: 'relative' }}>
      {/* Desktop subtle inline utility row (hidden on mobile!) */}
      {!compact && (room.slowModeSec > 0 || room.textChatMuted || visibleMessages.length > 0) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '5px 14px 2px',
            fontSize: 10.5,
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
            {room.slowModeSec > 0 && (
              <span className="meta-pill" style={{ padding: '1px 7px', fontSize: 10, color: '#fde68a' }}>
                Slow {room.slowModeSec}s
              </span>
            )}
            {room.textChatMuted && (
              <span className="meta-pill" style={{ padding: '1px 7px', fontSize: 10, color: '#fda4af' }}>
                Chat Muted
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClearLocal}
            title="Clear local chat view"
            style={{ color: 'rgba(203,213,225,0.45)', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5 }}
          >
            <Trash2 size={10} /> Clear
          </button>
        </div>
      )}

      {/* Message Stream */}
      <div
        ref={streamRef}
        onScroll={handleScroll}
        className={`chat-stream ${compact ? 'compact chat-fade-mask' : ''}`}
      >
        {visibleMessages.length === 0 ? (
          <div style={{ margin: 'auto', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
            No messages yet. Say hi!
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            // Compact dismissible welcome notice (first system message)
            if (msg.kind === 'system' && idx === 0 && msg.senderId === 'system' && msg.text.startsWith('Welcome')) {
              if (dismissedWelcome) return null;
              return (
                <div
                  key={msg.id}
                  className="chat-system-pill"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 10px',
                    fontSize: 11,
                  }}
                >
                  <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {msg.text}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDismissedWelcome(true)}
                    aria-label="Dismiss welcome notice"
                    style={{ color: 'rgba(255,255,255,0.45)', flexShrink: 0, display: 'grid', placeItems: 'center' }}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            }

            if (msg.kind === 'system') {
              return (
                <div key={msg.id} className="chat-system-pill">
                  {msg.text}
                </div>
              );
            }

            if (msg.kind === 'join') {
              const isVip = msg.senderVipLevel >= 2 || msg.senderRole !== 'member';
              return (
                <div key={msg.id} className="chat-join-line">
                  <span className="chat-join-dot" style={{ background: isVip ? '#fbbf24' : '#34d399' }} />
                  <span className={isVip ? 'vip-text' : ''} style={{ fontWeight: 700, color: isVip ? undefined : '#7dd3fc' }}>
                    {msg.senderName}
                  </span>
                  <span>{msg.text}</span>
                </div>
              );
            }

            if (msg.kind === 'gift' && msg.gift) {
              return (
                <div key={msg.id} className="chat-gift-card">
                  <span style={{ fontSize: 16 }}>{msg.gift.emoji}</span>
                  <span>
                    <strong style={{ color: '#fde047' }}>{msg.gift.senderName}</strong> sent{' '}
                    <strong>{msg.gift.name}</strong>{' '}
                    <span style={{ color: '#f9a8d4', fontWeight: 800 }}>×{msg.gift.count}</span> to{' '}
                    <strong style={{ color: '#f5d0fe' }}>{msg.gift.targetName}</strong>
                  </span>
                </div>
              );
            }

            if (msg.kind === 'red_envelope' && msg.envelope) {
              const env = msg.envelope;
              const alreadyClaimed = Boolean(me && env.claims.some((c) => c.userId === me.id));
              const isEmpty = env.claims.length >= env.totalSlots;
              return (
                <button
                  key={msg.id}
                  type="button"
                  disabled={alreadyClaimed || isEmpty}
                  className="chat-envelope-card"
                  onClick={() => onClaimEnvelope(env.id)}
                >
                  <span style={{ fontSize: 20 }}>🧧</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                      {env.senderName} dropped {env.totalCoins} coins!
                    </div>
                    <div style={{ fontSize: 10, color: '#fef08a', fontWeight: 600 }}>
                      {alreadyClaimed
                        ? 'Claimed ✓'
                        : isEmpty
                          ? 'All claimed'
                          : `Tap to grab (${env.claims.length}/${env.totalSlots}) →`}
                    </div>
                  </div>
                </button>
              );
            }

            const frame = getVipFrameStyle(msg.senderVipLevel, msg.senderRole);
            const sticker = msg.kind === 'sticker' ? PARTY_STICKERS.find((s) => s.id === msg.stickerId) : null;
            const isVip = msg.senderVipLevel >= 2 || msg.senderRole !== 'member';
            const bubbleClass =
              msg.senderRole === 'owner'
                ? `chat-bubble host ${compact ? 'compact' : ''}`
                : isVip
                  ? `chat-bubble vip ${compact ? 'compact' : ''}`
                  : `chat-bubble ${compact ? 'compact' : ''}`;

            return (
              <div key={msg.id} className="chat-row">
                {!compact && <AvatarSvg avatarId={msg.senderAvatarId} size={26} />}
                <div style={{ minWidth: 0, flex: 1 }}>
                  {sticker ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <button
                        type="button"
                        className={`chat-sender-btn ${isVip ? 'vip-text' : ''}`}
                        style={{ textAlign: 'left', color: isVip ? undefined : '#7dd3fc' }}
                        onClick={() => applyMention(msg.senderName)}
                      >
                        {frame.label ? `${frame.label} · ` : ''}
                        {msg.senderName}
                      </button>
                      <div className="sticker-tile" style={{ width: 82, padding: '8px 5px', background: sticker.bg }}>
                        <span className={`stk-${sticker.anim}`} style={{ fontSize: 28, lineHeight: 1 }}>
                          {sticker.emoji}
                        </span>
                        <span>{sticker.label}</span>
                      </div>
                    </div>
                  ) : (
                    <div className={bubbleClass}>
                      <button
                        type="button"
                        className={`chat-sender-btn ${isVip ? 'vip-text' : ''}`}
                        style={{ color: isVip ? undefined : '#7dd3fc' }}
                        onClick={() => {
                          if (!compact) {
                            setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${msg.senderName} `);
                            inputRef.current?.focus();
                          }
                        }}
                      >
                        {msg.senderRole === 'owner' ? '👑 ' : ''}
                        {msg.senderName}:
                      </button>
                      <span style={{ color: 'rgba(248, 250, 252, 0.94)' }}>{renderMessageText(msg)}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {showNewPill && (
          <button type="button" className="chat-new-pill" onClick={scrollToBottom}>
            <ArrowDown size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            New messages
          </button>
        )}
      </div>

      {/* Mobile Floating Circular Red Envelope Button */}
      {compact && (
        <button
          type="button"
          className="mob-envelope-fab"
          onClick={() => onDropEnvelope('Party Lucky Coins!', 500, 5)}
          aria-label="Drop Red Envelope"
          title="Drop Red Envelope"
        >
          🧧
        </button>
      )}

      {/* Desktop Sticker Drawer + Clean Composer */}
      {!compact && (
        <>
          {showStickers && (
            <div
              style={{
                padding: 8,
                borderTop: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(13, 10, 28, 0.94)',
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 6,
                maxHeight: 170,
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

          <form onSubmit={handleSubmit} className="chat-composer">
            {mentionSuggestions.length > 0 && (
              <div className="mention-dropdown" role="listbox" aria-label="Mention user">
                {mentionSuggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="mention-option"
                    onClick={() => applyMention(p.name)}
                  >
                    <AvatarSvg avatarId={p.avatarId} size={22} />
                    <span>@{p.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="icon-btn"
                style={{
                  width: 36,
                  height: 36,
                  background: 'rgba(244, 63, 94, 0.16)',
                  borderColor: 'rgba(251, 113, 133, 0.34)',
                  fontSize: 16,
                }}
                onClick={() => onDropEnvelope('Party Lucky Coins!', 500, 5)}
                title="Drop Red Envelope"
                aria-label="Drop Red Envelope"
              >
                🧧
              </button>
              <button
                type="button"
                className={`icon-btn ${showStickers ? 'active' : ''}`}
                style={{ width: 36, height: 36 }}
                onClick={() => setShowStickers((v) => !v)}
                aria-label="Animated stickers"
                title="Stickers"
              >
                <Smile size={16} />
              </button>
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 12,
                  padding: '0 4px 0 11px',
                  height: 36,
                  minWidth: 0,
                }}
              >
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={280}
                  disabled={chatDisabled}
                  placeholder={
                    chatDisabled
                      ? 'Chat muted by host'
                      : slowModeLeftSec > 0
                        ? `Wait ${slowModeLeftSec}s...`
                        : 'Say hi or @mention...'
                  }
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    fontSize: 12.5,
                    width: '100%',
                    color: '#fff',
                  }}
                />
                <button
                  type="submit"
                  disabled={chatDisabled || slowModeLeftSec > 0 || !text.trim()}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9,
                    display: 'grid',
                    placeItems: 'center',
                    color: text.trim() ? '#f0abfc' : 'rgba(255,255,255,0.35)',
                    flexShrink: 0,
                  }}
                  aria-label="Send message"
                >
                  {slowModeLeftSec > 0 ? <span style={{ fontSize: 10 }}>{slowModeLeftSec}</span> : <Send size={14} />}
                </button>
              </div>
              <button
                type="button"
                className="gift-cta"
                style={{ width: 36, height: 36, borderRadius: 999, flexShrink: 0 }}
                onClick={onOpenGiftModal}
                aria-label="Send gift"
                title="Send Virtual Gift"
              >
                <Gift size={16} />
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
