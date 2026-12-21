'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Crown, Flame, Lock, Mic, Plus, Users, X } from 'lucide-react';
import { AVATAR_PRESETS } from '@/lib/avatars';
import { DEFAULT_ROOM_ID, formatRoomId, getThemeConfig } from '@/lib/constants';
import type { ThemeId } from '@/lib/types';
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

interface LobbyCardRoom {
  roomId: string;
  title: string;
  desc: string;
  tag: string;
  tagBg: string;
  themeId: ThemeId;
  heatScore: number;
  onlineCount: number;
  seatedCount: number;
  speakers: string[];
  hasPasscode: boolean;
}

const FEATURED_ROOMS: LobbyCardRoom[] = [
  {
    roomId: 'ZIBBI-LIVE',
    title: 'Zibbi Neon Lounge',
    desc: 'Open Mic Showcase & Late Night Vibes',
    tag: 'LIVE STAGE',
    tagBg: 'linear-gradient(135deg, #ec4899, #f43f5e)',
    themeId: 'midnight',
    heatScore: 1280,
    onlineCount: 1,
    seatedCount: 0,
    speakers: ['nova', 'rex', 'luna', 'kairo'],
    hasPasscode: false,
  },
  {
    roomId: 'LOFI-909',
    title: 'Midnight Acoustic & Lo-Fi',
    desc: 'Unplugged Indie & Chill Beats',
    tag: 'LO-FI',
    tagBg: 'linear-gradient(135deg, #f59e0b, #d946ef)',
    themeId: 'velvet',
    heatScore: 840,
    onlineCount: 0,
    seatedCount: 0,
    speakers: ['aria', 'mira', 'zoe'],
    hasPasscode: false,
  },
  {
    roomId: 'SKY-777',
    title: 'Starlight Rooftop Chill',
    desc: 'No pressure, just late night talks',
    tag: 'CHILL',
    tagBg: 'linear-gradient(135deg, #38bdf8, #6366f1)',
    themeId: 'ocean',
    heatScore: 620,
    onlineCount: 0,
    seatedCount: 0,
    speakers: ['rex', 'vex', 'saya'],
    hasPasscode: false,
  },
  {
    roomId: 'SUN-404',
    title: 'Sunset Shayari & Fun',
    desc: 'Open voice hangouts & Red Envelopes',
    tag: 'HOT',
    tagBg: 'linear-gradient(135deg, #fb7185, #f97316)',
    themeId: 'aurora',
    heatScore: 950,
    onlineCount: 0,
    seatedCount: 0,
    speakers: ['zion', 'omari', 'blaze', 'luna'],
    hasPasscode: false,
  },
];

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
  miniPlayer?: React.ReactNode;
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
  miniPlayer,
}: EntryScreenProps) {
  const [name, setName] = useState(initialName);
  const [avatarId, setAvatarId] = useState(initialAvatarId);
  const [roomId, setRoomId] = useState(initialRoomId || DEFAULT_ROOM_ID);
  const [vipLevel, setVipLevel] = useState(initialVipLevel);
  const [passcode, setPasscode] = useState('');
  const [activeRooms, setActiveRooms] = useState<ActiveRoomSummary[]>([]);
  const [showMobilePass, setShowMobilePass] = useState(false);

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
        // Offline / transient error ignored safely
      }
    };
    void loadRooms();
    return () => {
      mounted = false;
    };
  }, []);

  const lobbyCards = useMemo<LobbyCardRoom[]>(() => {
    const byId = new Map<string, LobbyCardRoom>();
    // Seed with real active rooms first
    for (const r of activeRooms) {
      const preset = FEATURED_ROOMS.find((f) => f.roomId === r.roomId);
      const tId = (['midnight', 'velvet', 'ocean', 'aurora', 'cyber'].includes(r.themeId) ? r.themeId : 'midnight') as ThemeId;
      byId.set(r.roomId, {
        roomId: r.roomId,
        title: r.title,
        desc: preset?.desc ?? `${r.layout}-Seat Voice Stage • ${r.seatedCount} on mic`,
        tag: r.onlineCount > 0 ? 'LIVE NOW' : preset?.tag ?? 'OPEN',
        tagBg: r.onlineCount > 0 ? 'linear-gradient(135deg, #10b981, #06b6d4)' : preset?.tagBg ?? 'linear-gradient(135deg, #a855f7, #ec4899)',
        themeId: tId,
        heatScore: r.heatScore,
        onlineCount: r.onlineCount,
        seatedCount: r.seatedCount,
        speakers: preset?.speakers ?? ['nova', 'luna', 'kairo'],
        hasPasscode: r.hasPasscode,
      });
    }
    // Fill remaining featured lounges so the hub always feels vibrant & instantly browsable
    for (const f of FEATURED_ROOMS) {
      if (!byId.has(f.roomId)) {
        byId.set(f.roomId, f);
      }
    }
    return Array.from(byId.values()).slice(0, 4);
  }, [activeRooms]);

  const totalOnline = useMemo(
    () => activeRooms.reduce((acc, r) => acc + r.onlineCount, 0),
    [activeRooms],
  );

  const isVip = vipLevel >= 5;
  const displayName = name.trim() || 'Guest';

  const handleJoinRoom = (e?: React.FormEvent, overrideId?: string) => {
    e?.preventDefault();
    const cleanName = name.trim() || `Guest${Math.floor(100 + Math.random() * 899)}`;
    const cleanRoom = formatRoomId(overrideId || roomId) || DEFAULT_ROOM_ID;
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
      roomTitle: `${cleanName}'s Neon Lounge`,
    });
  };

  const renderRoomCard = (r: LobbyCardRoom, mobile = false) => {
    const t = getThemeConfig(r.themeId);
    return (
      <button
        key={r.roomId}
        type="button"
        className="room-card glass-panel"
        style={{ padding: mobile ? 14 : 16 }}
        onClick={() => {
          setRoomId(r.roomId);
          handleJoinRoom(undefined, r.roomId);
        }}
      >
        <div className="room-card-glow" style={{ background: t.swatch }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', position: 'relative', zIndex: 1 }}>
          <span className="room-card-tag" style={{ background: r.tagBg }}>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />
            {r.tag}
          </span>
          <span className="tabular-nums" style={{ fontSize: 11.5, fontWeight: 700, color: '#fde68a', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <Flame size={11} /> {r.heatScore.toLocaleString()}
          </span>
        </div>

        <div style={{ position: 'relative', zIndex: 1, minWidth: 0, width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <h3
              style={{
                fontFamily: 'var(--font-head)',
                fontSize: mobile ? 14.5 : 15.5,
                fontWeight: 700,
                color: '#fff',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {r.title}
            </h3>
            {r.hasPasscode && <Lock size={12} color="#fbbf24" />}
          </div>
          <p style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
            {r.desc}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginTop: 4, position: 'relative', zIndex: 1 }}>
          <div className="avatar-stack">
            {r.speakers.slice(0, 4).map((av) => (
              <div key={av} style={{ width: mobile ? 24 : 27, height: mobile ? 24 : 27 }}>
                <AvatarSvg avatarId={av} fluid />
              </div>
            ))}
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(241,245,249,0.78)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Users size={11} /> {r.onlineCount || r.speakers.length}
            </span>
            <span style={{ color: '#e879f9', fontWeight: 700 }}>Enter →</span>
          </span>
        </div>
      </button>
    );
  };

  const renderPartyPassForm = (compact = false) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 14 : 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
          Your Party Pass
        </span>
        <button
          type="button"
          onClick={() => setVipLevel((v) => (v >= 5 ? 0 : 6))}
          style={{
            padding: '5px 11px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: isVip ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.06)',
            border: isVip ? '1px solid rgba(251,191,36,0.52)' : '1px solid rgba(255,255,255,0.12)',
            color: isVip ? '#fde047' : 'rgba(226,232,240,0.68)',
          }}
        >
          <Crown size={11} /> VIP Preview: {isVip ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Live Avatar Preview */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: compact ? '6px 0' : '10px 0 4px' }}>
        <div
          className={isVip ? 'vip-ring' : ''}
          style={{
            width: compact ? 84 : 98,
            height: compact ? 84 : 98,
            borderRadius: '50%',
            padding: isVip ? 3 : 3,
            background: isVip ? undefined : 'rgba(255,255,255,0.16)',
            boxShadow: isVip ? '0 0 36px rgba(251,191,36,0.4)' : '0 10px 26px rgba(0,0,0,0.35)',
            transition: 'all 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', background: '#0e0c1f' }}>
            <AvatarSvg avatarId={avatarId} fluid />
          </div>
        </div>
        <div
          className={isVip ? 'vip-text' : ''}
          style={{
            fontFamily: 'var(--font-head)',
            fontSize: 19,
            fontWeight: 800,
            marginTop: 10,
            color: isVip ? undefined : '#fff',
          }}
        >
          {displayName}
        </div>
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
          {isVip ? 'VIP 6 • Golden Entrance Frame' : 'Standard Listener Pass'}
        </span>
      </div>

      <div>
        <label className="field-label" htmlFor={compact ? 'mob-display-name' : 'zibbi-display-name'}>
          Display Name
        </label>
        <input
          id={compact ? 'mob-display-name' : 'zibbi-display-name'}
          type="text"
          maxLength={24}
          placeholder="Your nickname..."
          className="text-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div>
        <div className="field-label">
          <span>Choose Character</span>
          <span style={{ textTransform: 'none', fontWeight: 500 }}>12 avatars</span>
        </div>
        <div className="avatar-picker-2row">
          {AVATAR_PRESETS.map((av) => (
            <button
              key={av.id}
              type="button"
              id={compact ? `mob-avatar-${av.id}` : `avatar-${av.id}`}
              className={`avatar-choice ${avatarId === av.id ? 'selected' : ''}`}
              onClick={() => setAvatarId(av.id)}
            >
              <AvatarSvg avatarId={av.id} size={compact ? 36 : 40} />
              <span>{av.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const bgGradient = getThemeConfig('midnight').bgGradient;

  return (
    <div className="lounge-bg" style={{ background: bgGradient }}>
      <div className="lounge-orb lounge-orb-1" />
      <div className="lounge-orb lounge-orb-2" />

      {/* DESKTOP: SPLIT 2-COLUMN PARTY HUB */}
      <main className="lobby-desktop">
        <div className="lobby-grid">
          {/* LEFT (~60%): Brand + Join Bar + Live Room Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="lobby-brand-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div className="brand-logo">
                  <Mic size={22} color="#fff" strokeWidth={2.5} />
                </div>
                <div>
                  <h1 className="brand-title">Zibbi Party Lounge</h1>
                  <p className="brand-sub">Drop into live HD voice rooms — zero download, instant vibe</p>
                </div>
              </div>
              <span className="meta-pill online" style={{ cursor: 'default' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} />
                {totalOnline > 0 ? `${totalOnline} live` : 'Live Audio Ready'}
              </span>
            </div>

            <form onSubmit={handleJoinRoom} className="lobby-join-bar glass-panel">
              <div className="lobby-join-input-wrap">
                <span style={{ color: 'var(--text-muted)', fontSize: 13, fontWeight: 800 }}>#</span>
                <input
                  id="zibbi-room-id"
                  type="text"
                  maxLength={16}
                  placeholder="Enter Room ID..."
                  className="lobby-join-input"
                  value={roomId}
                  onChange={(e) => setRoomId(formatRoomId(e.target.value))}
                />
              </div>
              <button
                id="btn-join-room"
                type="submit"
                disabled={joining}
                className="btn-ghost"
                style={{ height: 44, padding: '0 18px', borderRadius: 12, fontSize: 13, fontWeight: 700, color: '#fff' }}
              >
                {joining ? 'Joining...' : 'Join'}
                <ArrowRight size={15} />
              </button>
              <button
                id="btn-create-room"
                type="button"
                disabled={joining}
                className="gift-cta"
                onClick={handleCreateRoom}
                style={{ height: 44, padding: '0 18px', borderRadius: 12, fontSize: 13, flexShrink: 0 }}
              >
                <Plus size={16} strokeWidth={2.5} /> Create Room
              </button>
            </form>

            {requiresPasscode && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 14,
                  background: 'rgba(245,158,11,0.16)',
                  border: '1px solid rgba(251,191,36,0.4)',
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
                  placeholder="Enter 4-digit room passcode"
                  className="text-input"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  style={{ letterSpacing: '0.2em', fontWeight: 700 }}
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                style={{
                  padding: '10px 14px',
                  borderRadius: 14,
                  background: 'rgba(225,29,72,0.2)',
                  border: '1px solid rgba(251,113,133,0.45)',
                  color: '#ffe4e6',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}

            <div>
              <div className="field-label" style={{ marginBottom: 10 }}>
                <span>Live Voice Rooms</span>
                <span style={{ textTransform: 'none', color: '#6ee7b7', fontWeight: 600 }}>Tap any lounge to enter</span>
              </div>
              <div className="lobby-rooms-grid">
                {lobbyCards.map((r) => renderRoomCard(r, false))}
              </div>
            </div>
          </div>

          {/* RIGHT (~40%): Your Party Pass Card */}
          <div className="party-pass-card glass-panel">
            <div
              style={{
                position: 'absolute',
                top: -54,
                right: -54,
                width: 190,
                height: 190,
                borderRadius: '50%',
                background: 'rgba(217, 70, 239, 0.22)',
                filter: 'blur(54px)',
                pointerEvents: 'none',
              }}
            />
            {renderPartyPassForm(false)}
          </div>
        </div>
      </main>

      {/* MOBILE: COMPACT IDENTITY STRIP + SCROLLABLE ROOM CARDS + STICKY BOTTOM BAR */}
      <div className="lobby-mobile">
        <header className="lobby-mobile-top">
          <button
            type="button"
            className="glass-pill"
            onClick={() => setShowMobilePass(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              padding: '4px 13px 4px 5px',
              borderRadius: 999,
              minHeight: 44,
            }}
          >
            <div
              className={isVip ? 'vip-ring' : ''}
              style={{ width: 34, height: 34, borderRadius: '50%', padding: isVip ? 2 : 0, overflow: 'hidden', flexShrink: 0 }}
            >
              <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden' }}>
                <AvatarSvg avatarId={avatarId} fluid />
              </div>
            </div>
            <div style={{ textAlign: 'left', minWidth: 0 }}>
              <div
                className={isVip ? 'vip-text' : ''}
                style={{ fontSize: 13, fontWeight: 700, color: isVip ? undefined : '#fff', lineHeight: 1.15 }}
              >
                {displayName}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Tap to edit pass</div>
            </div>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="brand-logo" style={{ width: 34, height: 34, borderRadius: 11 }}>
              <Mic size={16} color="#fff" strokeWidth={2.5} />
            </div>
          </div>
        </header>

        <div className="lobby-mobile-list">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 2px 4px' }}>
            <h1 style={{ fontFamily: 'var(--font-head)', fontSize: 17, fontWeight: 800 }}>Live Voice Parties</h1>
            <span style={{ fontSize: 11.5, color: '#6ee7b7', fontWeight: 600 }}>
              ● {totalOnline > 0 ? `${totalOnline} online` : 'Ready'}
            </span>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                padding: '9px 12px',
                borderRadius: 12,
                background: 'rgba(225,29,72,0.2)',
                border: '1px solid rgba(251,113,133,0.45)',
                color: '#ffe4e6',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          {requiresPasscode && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 12,
                background: 'rgba(245,158,11,0.16)',
                border: '1px solid rgba(251,191,36,0.4)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Lock size={14} color="#fde047" />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder="4-digit passcode"
                className="text-input"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                style={{ padding: '7px 10px', fontSize: 13 }}
              />
            </div>
          )}

          {lobbyCards.map((r) => renderRoomCard(r, true))}
        </div>

        <form onSubmit={handleJoinRoom} className="lobby-mobile-sticky">
          <input
            type="text"
            maxLength={16}
            placeholder="Room ID..."
            className="text-input"
            value={roomId}
            onChange={(e) => setRoomId(formatRoomId(e.target.value))}
            style={{
              flex: 1,
              height: 44,
              padding: '0 12px',
              fontSize: 12.5,
              fontFamily: 'var(--font-head)',
              fontWeight: 700,
              textTransform: 'uppercase',
            }}
          />
          <button
            type="submit"
            disabled={joining}
            className="btn-ghost"
            style={{ height: 44, padding: '0 14px', borderRadius: 12, color: '#fff', fontWeight: 700, flexShrink: 0 }}
          >
            Join
          </button>
          <button
            type="button"
            disabled={joining}
            className="gift-cta"
            onClick={handleCreateRoom}
            style={{ height: 44, padding: '0 14px', borderRadius: 12, fontSize: 12.5, flexShrink: 0 }}
          >
            <Plus size={15} /> Create
          </button>
        </form>
      </div>

      {/* Mobile Edit Party Pass Bottom Sheet */}
      {showMobilePass && (
        <div className="modal-backdrop" onClick={() => setShowMobilePass(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit Party Pass">
            <div className="modal-header">
              <h3>Edit Party Pass</h3>
              <button type="button" className="icon-btn" onClick={() => setShowMobilePass(false)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {renderPartyPassForm(true)}
              <button type="button" className="btn-primary" style={{ height: 44 }} onClick={() => setShowMobilePass(false)}>
                Save Pass
              </button>
            </div>
          </div>
        </div>
      )}

      {miniPlayer}
    </div>
  );
}
