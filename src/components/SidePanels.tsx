'use client';

import { useState } from 'react';
import {
  Ban,
  Calendar,
  Check,
  Lock,
  Mic,
  MicOff,
  Radio,
  Shield,
  Sparkles,
  Swords,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { getVipFrameStyle } from '@/lib/avatars';
import { ROLE_ORDER, ROOM_THEMES } from '@/lib/constants';
import type { AudioQualityMode, Participant, RoomRole, RoomSnapshot, SlowModeSec, StageLayout, ThemeId } from '@/lib/types';
import { AvatarSvg } from './AvatarSvg';

function sortParticipants(list: Participant[]): Participant[] {
  return [...list].sort((a, b) => {
    const ra = ROLE_ORDER[a.role] ?? 3;
    const rb = ROLE_ORDER[b.role] ?? 3;
    if (ra !== rb) return ra - rb;
    const aSeated = a.seatIndex !== null ? 0 : 1;
    const bSeated = b.seatIndex !== null ? 0 : 1;
    if (aSeated !== bSeated) return aSeated - bSeated;
    if (b.vipLevel !== a.vipLevel) return b.vipLevel - a.vipLevel;
    return b.charmScore - a.charmScore;
  });
}

function canModerate(actorRole?: RoomRole, targetRole?: RoomRole): boolean {
  if (!actorRole || !targetRole) return false;
  return (ROLE_ORDER[actorRole] ?? 3) < (ROLE_ORDER[targetRole] ?? 3);
}

interface ParticipantsPanelProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  onAction: (action: Record<string, unknown>) => void;
  onMention: (name: string) => void;
}

export function ParticipantsPanel({ room, me, onAction, onMention }: ParticipantsPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const participants = sortParticipants(Object.values(room.participants));
  const isOwner = me?.role === 'owner';
  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', overflowY: 'auto', padding: 12 }}>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
        <span>{participants.length} online in {room.roomId}</span>
        <span>Auto-sorted by Role & VIP</span>
      </div>

      {participants.map((p) => {
        const frame = getVipFrameStyle(p.vipLevel, p.role);
        const isMe = me?.id === p.id;
        const expanded = selectedId === p.id;
        const canMod = isStaff && !isMe && canModerate(me?.role, p.role);

        return (
          <div key={p.id} className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(expanded ? null : p.id)}
              onKeyDown={(e) => e.key === 'Enter' && setSelectedId(expanded ? null : p.id)}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                <AvatarSvg avatarId={p.avatarId} size={36} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>
                      {p.name}
                      {isMe ? ' (You)' : ''}
                    </span>
                    {frame.label && (
                      <span className="role-chip" style={{ background: frame.badgeBg, color: frame.badgeText }}>
                        {frame.label}
                      </span>
                    )}
                    {p.isBot && (
                      <span className="role-chip" style={{ background: 'rgba(56,189,248,0.18)', color: '#7dd3fc' }}>
                        SIM
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {p.seatIndex !== null ? `On Seat ${p.seatIndex === 0 ? 'Host' : p.seatIndex}` : 'Listener'} • Charm {p.charmScore}
                  </div>
                </div>
              </div>
              {p.seatIndex !== null && (
                <span style={{ color: p.isSelfMuted || p.mutedByStaff ? '#fb7185' : '#34d399' }}>
                  {p.isSelfMuted || p.mutedByStaff ? <MicOff size={14} /> : <Mic size={14} />}
                </span>
              )}
            </div>

            {expanded && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ fontSize: 11, padding: '5px 8px' }}
                  onClick={() => onMention(p.name)}
                >
                  @Mention
                </button>
                {isStaff && p.seatIndex === null && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 11, padding: '5px 8px', color: '#6ee7b7' }}
                    onClick={() => onAction({ type: 'invite_to_seat', userId: p.id })}
                  >
                    <UserPlus size={12} /> Invite Mic
                  </button>
                )}
                {canMod && p.seatIndex !== null && (
                  <>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 11, padding: '5px 8px' }}
                      onClick={() => onAction({ type: 'staff_mute_seat', seatIndex: p.seatIndex, muted: !p.mutedByStaff })}
                    >
                      {p.mutedByStaff ? <Mic size={12} /> : <MicOff size={12} />} {p.mutedByStaff ? 'Unmute' : 'Mute'}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 11, padding: '5px 8px' }}
                      onClick={() => onAction({ type: 'remove_from_seat', userId: p.id })}
                    >
                      <UserMinus size={12} /> Unseat
                    </button>
                  </>
                )}
                {isOwner && !isMe && (
                  <>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 11, padding: '5px 8px', color: '#e9d5ff' }}
                      onClick={() => onAction({ type: 'set_role', userId: p.id, role: p.role === 'deputy' ? 'member' : 'deputy' })}
                    >
                      <Shield size={12} /> {p.role === 'deputy' ? 'Remove Deputy' : 'Make Deputy'}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ fontSize: 11, padding: '5px 8px', color: '#7dd3fc' }}
                      onClick={() => onAction({ type: 'set_role', userId: p.id, role: p.role === 'admin' ? 'member' : 'admin' })}
                    >
                      <Shield size={12} /> {p.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                    </button>
                  </>
                )}
                {canMod && (
                  <>
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ fontSize: 11, padding: '5px 8px' }}
                      onClick={() => onAction({ type: 'kick_user', userId: p.id })}
                    >
                      Kick
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      style={{ fontSize: 11, padding: '5px 8px' }}
                      onClick={() => onAction({ type: 'ban_user', userId: p.id })}
                    >
                      <Ban size={12} /> Room Ban
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {isDeputyOrOwner && room.bannedIds.length > 0 && (
        <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid var(--border-glass)' }}>
          <div className="field-label">Room-Banned IDs ({room.bannedIds.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {room.bannedIds.map((bid) => (
              <div key={bid} className="list-card">
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{bid}</span>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ fontSize: 11, padding: '3px 8px' }}
                  onClick={() => onAction({ type: 'unban_user', userId: bid })}
                >
                  Unban
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface SeatQueuePanelProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  onAction: (action: Record<string, unknown>) => void;
}

export function SeatQueuePanel({ room, me, onAction }: SeatQueuePanelProps) {
  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const isSeated = me?.seatIndex !== null && me?.seatIndex !== undefined;
  const inQueue = Boolean(me && room.seatQueue.some((q) => q.userId === me.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', overflowY: 'auto', padding: 12 }}>
      <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700 }}>
            Mode: {room.seatMode === 'free' ? 'Free-Mic (Instant Join)' : 'Approval-Only Queue'}
          </span>
          {(me?.role === 'owner' || me?.role === 'deputy') && (
            <button
              type="button"
              className="btn-ghost"
              style={{ fontSize: 11, padding: '4px 9px' }}
              onClick={() =>
                onAction({
                  type: 'update_settings',
                  seatMode: room.seatMode === 'free' ? 'approval' : 'free',
                })
              }
            >
              Switch
            </button>
          )}
        </div>
        {!isSeated && (
          <button
            type="button"
            className={inQueue ? 'btn-ghost' : 'btn-primary'}
            onClick={() =>
              onAction(inQueue ? { type: 'cancel_seat_request' } : { type: 'request_seat', preferredSeat: null })
            }
          >
            {inQueue ? 'Cancel Seat Request' : 'Request Mic Seat'}
          </button>
        )}
      </div>

      <div className="field-label" style={{ marginBottom: 0 }}>
        <span>Pending Requests ({room.seatQueue.length})</span>
      </div>

      {room.seatQueue.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', textAlign: 'center', padding: '24px 12px' }}>
          No listeners waiting in the seat queue.
        </div>
      ) : (
        room.seatQueue.map((q) => (
          <div key={q.userId} className="list-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <AvatarSvg avatarId={q.avatarId} size={34} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{q.userName}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {q.preferredSeat !== null ? `Prefers Seat ${q.preferredSeat}` : 'Any open seat'}
                </div>
              </div>
            </div>
            {isStaff && (
              <div style={{ display: 'flex', gap: 5 }}>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 30, height: 30, background: 'rgba(16,185,129,0.22)', color: '#6ee7b7' }}
                  onClick={() => onAction({ type: 'approve_seat_request', userId: q.userId })}
                  aria-label={`Approve ${q.userName}`}
                >
                  <Check size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  style={{ width: 30, height: 30 }}
                  onClick={() => onAction({ type: 'reject_seat_request', userId: q.userId })}
                  aria-label={`Reject ${q.userName}`}
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

interface RoomSettingsPanelProps {
  room: RoomSnapshot;
  me: Participant | undefined;
  onAction: (action: Record<string, unknown>) => void;
  onOpenDemoLab: () => void;
}

export function RoomSettingsPanel({ room, me, onAction, onOpenDemoLab }: RoomSettingsPanelProps) {
  const isOwner = me?.role === 'owner';
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';
  const isStaff = isDeputyOrOwner || me?.role === 'admin';

  const [titleDraft, setTitleDraft] = useState(room.title);
  const [passcodeDraft, setPasscodeDraft] = useState(room.passcode || '');
  const [eventTitle, setEventTitle] = useState(room.eventBanner?.title || '');
  const [eventTime, setEventTime] = useState(room.eventBanner?.scheduledFor || 'Tonight 9:00 PM IST');
  const [pkDuration, setPkDuration] = useState(60);
  const [pkMode, setPkMode] = useState<'sides' | 'seats'>('sides');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%', overflowY: 'auto', padding: 12 }}>
      {!isStaff && (
        <div
          style={{
            padding: 10,
            borderRadius: 12,
            background: 'rgba(255,255,255,0.05)',
            fontSize: 12,
            color: 'var(--text-secondary)',
          }}
        >
          Viewing room settings as Listener. Staff permissions are enforced strictly within {room.roomId}.
        </div>
      )}

      {/* Room Title (Owner) */}
      {isOwner && (
        <div>
          <div className="field-label">Room Title</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="text-input"
              maxLength={48}
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              style={{ padding: '8px 10px', fontSize: 13 }}
            />
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onAction({ type: 'update_settings', title: titleDraft })}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Switchable Stage Layout */}
      <div>
        <div className="field-label">Stage Layout</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          {([9, 12, 2] as StageLayout[]).map((layout) => (
            <button
              key={layout}
              type="button"
              disabled={!isDeputyOrOwner}
              className={room.layout === layout ? 'btn-primary' : 'btn-ghost'}
              style={{ padding: '8px 6px', fontSize: 12 }}
              onClick={() => onAction({ type: 'update_settings', layout })}
            >
              {layout === 2 ? '2-Seat Duo' : `${layout}-Seat`}
            </button>
          ))}
        </div>
      </div>

      {/* Room Audio Quality Mode: Normal vs High Quality + Auto-HQ */}
      <div className="audio-mode-card">
        <div className="field-label" style={{ marginBottom: 6 }}>
          <span>Room Audio Mode</span>
          <span style={{ color: room.autoHqQuality ? '#34d399' : '#bae6fd', textTransform: 'none', fontWeight: 700 }}>
            {room.autoHqQuality ? 'Auto-HQ Active' : room.audioMode === 'hq' ? 'HD 48kHz' : 'Normal 24kHz'}
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {([
            { id: 'normal' as AudioQualityMode, title: 'Normal Mode', sub: '24kHz • 32 kbps', autoHq: false },
            { id: 'hq' as AudioQualityMode, title: 'High Quality', sub: '48kHz HD • 128 kbps', autoHq: true },
          ]).map((opt) => {
            const selected = room.audioMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!isDeputyOrOwner}
                className={`audio-mode-btn ${selected ? (opt.id === 'hq' ? 'active-hq' : 'active-normal') : ''}`}
                onClick={() =>
                  onAction({
                    type: 'update_settings',
                    audioMode: opt.id,
                    autoHqQuality: opt.autoHq,
                  })
                }
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 800 }}>
                  {opt.id === 'hq' ? <Sparkles size={12} color="#34d399" /> : <Radio size={12} color="#93c5fd" />}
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
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Automatically upgrades voice to 48kHz HD on healthy links</div>
          </div>
          <button
            type="button"
            disabled={!isDeputyOrOwner}
            className={`switch-btn ${room.autoHqQuality ? 'on' : ''}`}
            onClick={() => onAction({ type: 'update_settings', autoHqQuality: !room.autoHqQuality })}
            aria-label="Toggle auto-convert to high quality audio"
          >
            <span className="switch-knob" />
          </button>
        </div>
      </div>

      {/* Lounge Theme */}
      <div>
        <div className="field-label">Lounge Theme</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {ROOM_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={!isOwner}
              className="list-card"
              style={{
                justifyContent: 'flex-start',
                gap: 8,
                cursor: isOwner ? 'pointer' : 'not-allowed',
                borderColor: room.themeId === t.id ? 'var(--gold)' : undefined,
              }}
              onClick={() => onAction({ type: 'update_settings', themeId: t.id as ThemeId })}
            >
              <span style={{ width: 20, height: 20, borderRadius: 6, background: t.swatch, flexShrink: 0 }} />
              <span style={{ fontSize: 11.5, fontWeight: 700 }}>{t.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Mic & Chat Controls */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="field-label" style={{ marginBottom: 0 }}>Controls</div>

        <div className="switch-row">
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Approval-Only Mic Queue</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Require staff approval to take mic</div>
          </div>
          <button
            type="button"
            disabled={!isDeputyOrOwner}
            className={`switch-btn ${room.seatMode === 'approval' ? 'on' : ''}`}
            onClick={() =>
              onAction({ type: 'update_settings', seatMode: room.seatMode === 'approval' ? 'free' : 'approval' })
            }
            aria-label="Toggle approval queue mode"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="switch-row">
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Guest Soundboard</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Allow seated guests to trigger SFX</div>
          </div>
          <button
            type="button"
            disabled={!isOwner}
            className={`switch-btn ${room.soundboardEnabledForGuests ? 'on' : ''}`}
            onClick={() =>
              onAction({ type: 'update_settings', soundboardEnabledForGuests: !room.soundboardEnabledForGuests })
            }
            aria-label="Toggle guest soundboard"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="switch-row">
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Mute Listener Chat</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Only staff can send text messages</div>
          </div>
          <button
            type="button"
            disabled={!isStaff}
            className={`switch-btn ${room.textChatMuted ? 'on' : ''}`}
            onClick={() => onAction({ type: 'update_settings', textChatMuted: !room.textChatMuted })}
            aria-label="Toggle mute listener chat"
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="switch-row">
          <div style={{ fontSize: 12.5, fontWeight: 700 }}>Chat Slow-Mode</div>
          <div style={{ display: 'flex', gap: 4 }}>
            {([0, 5, 10] as SlowModeSec[]).map((s) => (
              <button
                key={s}
                type="button"
                disabled={!isStaff}
                className="btn-ghost"
                style={{
                  padding: '4px 8px',
                  fontSize: 11,
                  borderColor: room.slowModeSec === s ? 'var(--accent-2)' : undefined,
                  color: room.slowModeSec === s ? '#fff' : undefined,
                }}
                onClick={() => onAction({ type: 'update_settings', slowModeSec: s })}
              >
                {s === 0 ? 'Off' : `${s}s`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Optional 4-digit Passcode (Owner) */}
      {isOwner && (
        <div>
          <div className="field-label">
            <span><Lock size={11} style={{ verticalAlign: 'middle' }} /> 4-Digit Room Passcode</span>
            {room.hasPasscode && <span style={{ color: '#fde047', textTransform: 'none' }}>Active</span>}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="e.g. 2468"
              className="text-input"
              value={passcodeDraft}
              onChange={(e) => setPasscodeDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
              style={{ padding: '7px 10px', fontSize: 13, letterSpacing: '0.18em' }}
            />
            <button
              type="button"
              className="btn-ghost"
              onClick={() => onAction({ type: 'update_settings', passcode: passcodeDraft || null })}
            >
              Set
            </button>
            {room.hasPasscode && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => {
                  setPasscodeDraft('');
                  onAction({ type: 'update_settings', passcode: null });
                }}
              >
                Off
              </button>
            )}
          </div>
        </div>
      )}

      {/* PK Battle Mode Toggle (Owner / Deputy) */}
      {isDeputyOrOwner && (
        <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
            <Swords size={14} color="#f472b6" /> PK Battle Mode
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <select
              className="text-input"
              style={{ padding: '6px 8px', fontSize: 12 }}
              value={pkMode}
              onChange={(e) => setPkMode(e.target.value as 'sides' | 'seats')}
            >
              <option value="sides">Left vs Right Sides</option>
              <option value="seats">Seat 1 vs Seat 2</option>
            </select>
            <select
              className="text-input"
              style={{ padding: '6px 8px', fontSize: 12 }}
              value={pkDuration}
              onChange={(e) => setPkDuration(Number(e.target.value))}
            >
              <option value={30}>30 seconds</option>
              <option value={60}>60 seconds</option>
              <option value={120}>2 minutes</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1, padding: '7px 10px', fontSize: 12 }}
              onClick={() =>
                onAction({
                  type: 'start_pk',
                  mode: pkMode,
                  durationSec: pkDuration,
                  leftSeatIndex: 1,
                  rightSeatIndex: 2,
                })
              }
            >
              Start PK Battle
            </button>
            {room.pkBattle && (
              <button
                type="button"
                className="btn-danger"
                style={{ padding: '7px 10px', fontSize: 12 }}
                onClick={() => onAction({ type: 'stop_pk' })}
              >
                End
              </button>
            )}
          </div>
        </div>
      )}

      {/* Scheduled Event Banner (Owner / Deputy) */}
      {isDeputyOrOwner && (
        <div className="list-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700 }}>
            <Calendar size={14} color="#fde047" /> Scheduled Event Banner
          </div>
          <input
            type="text"
            className="text-input"
            placeholder="Event title (e.g. Karaoke Night)"
            maxLength={72}
            value={eventTitle}
            onChange={(e) => setEventTitle(e.target.value)}
            style={{ padding: '7px 10px', fontSize: 12 }}
          />
          <input
            type="text"
            className="text-input"
            placeholder="When (e.g. Tonight 9 PM)"
            maxLength={40}
            value={eventTime}
            onChange={(e) => setEventTime(e.target.value)}
            style={{ padding: '7px 10px', fontSize: 12 }}
          />
          <button
            type="button"
            className="btn-gold"
            style={{ padding: '7px 10px', fontSize: 12 }}
            onClick={() => onAction({ type: 'set_event_banner', title: eventTitle, scheduledFor: eventTime })}
          >
            Publish Banner
          </button>
        </div>
      )}

      {/* Quick shortcut to Demo Lab */}
      <button type="button" className="btn-ghost" onClick={onOpenDemoLab} style={{ width: '100%' }}>
        Open Demo / Simulation Controls
      </button>
    </div>
  );
}
