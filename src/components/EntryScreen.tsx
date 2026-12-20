'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Flame, Lock, Mic, Plus, Radio, Sparkles, Users } from 'lucide-react';
import { AVATAR_PRESETS } from '@/lib/avatars';
import { DEFAULT_ROOM_ID, formatRoomId } from '@/lib/constants';
import { AvatarSvg } from './AvatarSvg';

interface ActiveRoomSummary {
  roomId: string;
  title: string;
  onlineCount: number;
  seatedCount: number;
  layout: number;
  themeId: string;
  heatScore: number;
  hasPasscode: boolean;
}

interface EntryScreenProps {
  initialRoomId: string;
  initialName: string;
  initialAvatarId: string;
  initialVipLevel: number;
  joining: boolean;
  error: string | null;
  requiresPasscode: boolean;
  onJoin: (params: {
    name: string;
    avatarId: string;
    roomId: string;
    isCreate: boolean;
    vipLevel: number;
    passcode?: string;
    roomTitle?: string;
  }) => void;
}

export function EntryScreen({
  initialRoomId,
  initialName,
  initialAvatarId,
  initialVipLevel,
  joining,
  error,
  requiresPasscode,
  onJoin,
}: EntryScreenProps) {
  const [name, setName] = useState(initialName);
  const [avatarId, setAvatarId] = useState(initialAvatarId);
  const [roomId, setRoomId] = useState(initialRoomId || DEFAULT_ROOM_ID);
  const [vipLevel, setVipLevel] = useState(initialVipLevel);
  const [passcode, setPasscode] = useState('');
  const [roomTitle, setRoomTitle] = useState('');
  const [activeRooms, setActiveRooms] = useState<ActiveRoomSummary[]>([]);

  useEffect(() => {
    if (initialRoomId) setRoomId(initialRoomId);
  }, [initialRoomId]);

  useEffect(() => {
    let mounted = true;
    const loadRooms = async () => {
      try {
        const res = await fetch('/api/rooms', { cache: 'no-store' });
        const data = (await res.json()) as { ok: boolean; rooms?: ActiveRoomSummary[] };
        if (mounted && data.ok && data.rooms) {
          setActiveRooms(data.rooms);
        }
      } catch {
        // Ignore
      }
    };
    void loadRooms();
    return () => {
      mounted = false;
    };
  }, []);

  const handleJoinRoom = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanName = name.trim() || `Guest${Math.floor(100 + Math.random() * 899)}`;
    const cleanRoom = formatRoomId(roomId) || DEFAULT_ROOM_ID;
    onJoin({
      name: cleanName,
      avatarId,
      roomId: cleanRoom,
      isCreate: false,
      vipLevel,
      passcode: passcode.trim() || undefined,
    });
  };

  const handleCreateRoom = () => {
    const cleanName = name.trim() || `Host${Math.floor(100 + Math.random() * 899)}`;
    const randCode = `ZIBBI-${Math.floor(1000 + Math.random() * 9000)}`;
    onJoin({
      name: cleanName,
      avatarId,
      roomId: randCode,
      isCreate: true,
      vipLevel: Math.max(vipLevel, 6),
      roomTitle: roomTitle.trim() || `${cleanName}'s Neon Lounge`,
    });
  };

  return (
    <div
      className="lounge-bg"
      style={{
        background:
          'radial-gradient(ellipse 90% 60% at 50% -10%, rgba(139, 92, 246, 0.36), transparent 62%), radial-gradient(ellipse 70% 55% at 88% 92%, rgba(236, 72, 153, 0.24), transparent 60%), linear-gradient(165deg, #0b071a 0%, #120b2d 46%, #070412 100%)',
      }}
    >
      <div className="lounge-orb lounge-orb-1" />
      <div className="lounge-orb lounge-orb-2" />
      <div className="lounge-orb lounge-orb-3" />

      <main className="entry-scroll">
        <div className="entry-card glass-panel">
          <div className="entry-brand">
            <div className="brand-mark">
              <div className="brand-logo">
                <Mic size={22} color="#fff" strokeWidth={2.5} />
              </div>
              <div>
                <h1 className="brand-title">Zibbi</h1>
                <p className="brand-sub">Live Voice Party Room • Core Engine</p>
              </div>
            </div>
            <span className="meta-pill" style={{ color: '#a7f3d0', borderColor: 'rgba(52,211,153,0.4)' }}>
              <Radio size={11} /> LIVE
            </span>
          </div>

          <form onSubmit={handleJoinRoom} style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            <div>
              <label className="field-label" htmlFor="zibbi-display-name">
                <span>Display Name</span>
                <button
                  type="button"
                  onClick={() => setVipLevel((v) => (v === 6 ? 0 : 6))}
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: vipLevel >= 5 ? '#fde047' : 'rgba(226,224,247,0.6)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    textTransform: 'none',
                  }}
                >
                  <Sparkles size={11} /> {vipLevel >= 5 ? 'VIP Badge: ON' : 'VIP Preview: OFF'}
                </button>
              </label>
              <input
                id="zibbi-display-name"
                type="text"
                maxLength={24}
                placeholder="Enter your nickname..."
                className="text-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <div className="field-label">
                <span>Choose Avatar</span>
                <span style={{ fontSize: 11, textTransform: 'none', color: 'var(--text-muted)' }}>
                  Enter as silent listener
                </span>
              </div>
              <div className="avatar-picker-grid">
                {AVATAR_PRESETS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    id={`avatar-${av.id}`}
                    className={`avatar-choice ${avatarId === av.id ? 'selected' : ''}`}
                    onClick={() => setAvatarId(av.id)}
                  >
                    <AvatarSvg avatarId={av.id} size={46} />
                    <span>{av.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'end' }}>
              <div>
                <label className="field-label" htmlFor="zibbi-room-id">
                  <span>Room ID / Invite Code</span>
                </label>
                <input
                  id="zibbi-room-id"
                  type="text"
                  maxLength={16}
                  placeholder="ZIBBI-LIVE"
                  className="text-input"
                  style={{ fontFamily: 'var(--font-head)', letterSpacing: '0.05em', textTransform: 'uppercase' }}
                  value={roomId}
                  onChange={(e) => setRoomId(formatRoomId(e.target.value))}
                />
              </div>
              <button
                id="btn-join-room"
                type="submit"
                disabled={joining}
                className="btn-primary"
                style={{ height: 43, padding: '0 20px' }}
              >
                {joining ? 'Joining...' : 'Join'}
                <ArrowRight size={16} />
              </button>
            </div>

            {requiresPasscode && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(251, 191, 36, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <Lock size={16} color="#fde047" />
                <input
                  id="zibbi-passcode"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="4-digit passcode"
                  className="text-input"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  style={{ letterSpacing: '0.25em', fontWeight: 700 }}
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                style={{
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: 'rgba(225, 29, 72, 0.18)',
                  border: '1px solid rgba(251, 113, 133, 0.45)',
                  color: '#ffe4e6',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '2px 0' }}>
              <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>OR START A NEW ROOM</span>
              <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' }} />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="zibbi-new-title"
                type="text"
                maxLength={42}
                placeholder="Optional room title..."
                className="text-input"
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
              />
              <button
                id="btn-create-room"
                type="button"
                disabled={joining}
                className="btn-gold"
                onClick={handleCreateRoom}
                style={{ flexShrink: 0, height: 43, padding: '0 16px' }}
              >
                <Plus size={16} /> Create Room
              </button>
            </div>
          </form>

          {activeRooms.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <div className="field-label" style={{ marginBottom: 8 }}>
                <span>Live Prototype Rooms</span>
                <span style={{ fontSize: 11, textTransform: 'none', color: 'var(--text-muted)' }}>Tap to prefill</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {activeRooms.slice(0, 4).map((r) => (
                  <button
                    key={r.roomId}
                    type="button"
                    className="list-card"
                    style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => {
                      setRoomId(r.roomId);
                      const cleanName = name.trim() || `Guest${Math.floor(100 + Math.random() * 899)}`;
                      onJoin({
                        name: cleanName,
                        avatarId,
                        roomId: r.roomId,
                        isCreate: false,
                        vipLevel,
                      });
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 13 }}>{r.title}</span>
                        {r.hasPasscode && <Lock size={11} color="#fbbf24" />}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-head)' }}>
                        {r.roomId} • {r.layout}-Seat • {r.seatedCount} on mic
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      <span className="meta-pill heat">
                        <Flame size={10} /> {r.heatScore}
                      </span>
                      <span className="meta-pill online">
                        <Users size={10} /> {r.onlineCount}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p style={{ marginTop: 14, fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.45 }}>
            Tip: Open this same URL in two tabs or devices with the same Room ID to test live multi-user voice & sync, or toggle{' '}
            <strong style={{ color: '#ddd6fe' }}>Demo Lab</strong> inside the room.
          </p>
        </div>
      </main>
    </div>
  );
}
