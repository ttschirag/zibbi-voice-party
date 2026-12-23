'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Flame,
  FlaskConical,
  Gift,
  Heart,
  Home,
  Link2,
  LogOut,
  Menu,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  Music,
  Palette,
  Plus,
  Send,
  Settings,
  Sliders,
  Smile,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { AVATAR_PRESETS } from '@/lib/avatars';
import {
  MusicSynthEngine,
  isAudioSuspended,
  playSoundEffect,
  resumeAudioContext,
} from '@/lib/client/audio-engine';
import { BackgroundSessionManager } from '@/lib/client/background-session';
import { RoomTransport } from '@/lib/client/room-transport';
import { WebRTCVoiceEngine, type AudioDiagnostics } from '@/lib/client/webrtc-engine';
import {
  DEFAULT_ROOM_ID,
  PARTY_STICKERS,
  ROOM_THEMES,
  SOUNDBOARD_COOLDOWN_MS,
  formatRoomId,
  getThemeConfig,
} from '@/lib/constants';
import type {
  AudioQualityMode,
  ConnectionStatus,
  GiftPayload,
  Participant,
  ReactionKind,
  RoomActionPayload,
  RoomActionResult,
  RoomSnapshot,
  SeatReactionEvent,
  SeatState,
  ServerEvent,
  SoundEffectId,
  ThemeId,
  VipEntranceEvent,
} from '@/lib/types';
import {
  AudioSettingsModal,
  DemoLabModal,
  GiftModal,
  MusicModal,
  RoomInfoModal,
  RulesModal,
  SeatActionModal,
  SoundboardModal,
} from './AudioModals';
import { AvatarSvg } from './AvatarSvg';
import { ChatPanel } from './ChatPanel';
import { EntryScreen } from './EntryScreen';
import { FloatingMiniPlayer } from './FloatingMiniPlayer';
import { ParticipantsPanel, RoomSettingsPanel, SeatQueuePanel } from './SidePanels';
import { StageView } from './StageView';

interface ToastItem {
  id: string;
  message: string;
  level: 'info' | 'warn' | 'success' | 'error';
}

type ModalKind =
  | null
  | 'music'
  | 'soundboard'
  | 'audio'
  | 'rules'
  | 'info'
  | 'gift'
  | 'demo'
  | 'seat'
  | 'mobile_tools'
  | 'participants'
  | 'queue'
  | 'settings';

function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'ssr_user';
  let id = window.sessionStorage.getItem('zibbi_client_id');
  if (!id) {
    id = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem('zibbi_client_id', id);
  }
  return id;
}

function burstParticles(emojis: string[]): void {
  if (typeof document === 'undefined') return;
  for (let i = 0; i < 16; i++) {
    const p = document.createElement('div');
    p.className = 'zibbi-particle';
    p.textContent = emojis[i % emojis.length];
    p.style.left = `${window.innerWidth / 2 + (Math.random() - 0.5) * 140}px`;
    p.style.top = `${window.innerHeight / 2 + (Math.random() - 0.5) * 90}px`;
    p.style.setProperty('--tx', `${(Math.random() - 0.5) * 320}px`);
    p.style.setProperty('--ty', `${-120 - Math.random() * 200}px`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 240}deg`);
    document.body.appendChild(p);
    window.setTimeout(() => p.remove(), 1350);
  }
}

export function VoicePartyRoom() {
  const [clientId, setClientId] = useState('u_init');
  const [initialRoomId, setInitialRoomId] = useState(DEFAULT_ROOM_ID);
  const [savedName, setSavedName] = useState('');
  const [savedAvatar, setSavedAvatar] = useState(AVATAR_PRESETS[0].id);
  const [savedVip, setSavedVip] = useState(0);
  const [followedRooms, setFollowedRooms] = useState<string[]>([]);

  const [inRoom, setInRoom] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [requiresPasscode, setRequiresPasscode] = useState(false);

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [connStatus, setConnStatus] = useState<ConnectionStatus>('connecting');
  const [minimized, setMinimized] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'participants' | 'queue' | 'settings'>('chat');
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedSeatIndex, setSelectedSeatIndex] = useState<number | null>(null);
  const [giftTargetId, setGiftTargetId] = useState<string | undefined>(undefined);
  const [showThemePopover, setShowThemePopover] = useState(false);
  const [localThemeOverride, setLocalThemeOverride] = useState<ThemeId | null>(null);

  // Mobile unified composer state
  const [mobComposerOpen, setMobComposerOpen] = useState(false);
  const [mobText, setMobText] = useState('');
  const [mobShowStickers, setMobShowStickers] = useState(false);

  const [audioLevels, setAudioLevels] = useState<Record<string, number>>({});
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(0.9);
  const [musicVolume, setMusicVolume] = useState(0.4);
  const [sfxVolume, setSfxVolume] = useState(0.75);
  const [musicDucking, setMusicDucking] = useState(true);
  const [studioEnhancer, setStudioEnhancer] = useState(true);
  const [localAudioModeOverride, setLocalAudioModeOverride] = useState<AudioQualityMode | null>(null);
  const [localAutoHqOverride, setLocalAutoHqOverride] = useState<boolean | null>(null);
  const [audioDiagnostics, setAudioDiagnostics] = useState<AudioDiagnostics | null>(null);
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);
  const [micDeviceId, setMicDeviceId] = useState('');
  const [outputDeviceId, setOutputDeviceId] = useState('');
  const [customTrackName, setCustomTrackName] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [activeReactions, setActiveReactions] = useState<SeatReactionEvent[]>([]);
  const [vipBanner, setVipBanner] = useState<VipEntranceEvent | null>(null);
  const [giftBanner, setGiftBanner] = useState<GiftPayload | null>(null);
  const [copiedKey, setCopiedKey] = useState<'id' | 'url' | null>(null);
  const [clearedBeforeTs, setClearedBeforeTs] = useState(0);
  const [sfxCooldownUntil, setSfxCooldownUntil] = useState(0);
  const [slowCooldownUntil, setSlowCooldownUntil] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());
  const [autoChatEnabled, setAutoChatEnabled] = useState(false);
  const [prefillMention, setPrefillMention] = useState<{ name: string; ts: number } | null>(null);

  const transportRef = useRef<RoomTransport | null>(null);
  const webrtcRef = useRef<WebRTCVoiceEngine | null>(null);
  const musicSynthRef = useRef<MusicSynthEngine | null>(null);
  const bgSessionRef = useRef<BackgroundSessionManager | null>(null);
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const customAudioUrlRef = useRef<string | null>(null);
  const musicVolumeRef = useRef(musicVolume);
  musicVolumeRef.current = musicVolume;
  const sfxVolumeRef = useRef(sfxVolume);
  sfxVolumeRef.current = sfxVolume;

  // Always-fresh refs for background handlers & transparent rejoin after server restart
  const roomRef = useRef<RoomSnapshot | null>(null);
  const lastKnownRoomRef = useRef<RoomSnapshot | null>(null);
  const lastKnownMeRef = useRef<Participant | null>(null);
  const lastKnownPasscodeRef = useRef<string | undefined>(undefined);
  const inRoomRef = useRef(false);
  const wasRemovedRef = useRef(false);
  const savedNameRef = useRef(savedName);
  savedNameRef.current = savedName;
  const savedAvatarRef = useRef(savedAvatar);
  savedAvatarRef.current = savedAvatar;
  const savedVipRef = useRef(savedVip);
  savedVipRef.current = savedVip;
  const handleToggleSelfMuteRef = useRef<() => void>(() => {});
  const handleEnableAudioRef = useRef<() => Promise<void>>(async () => {});

  roomRef.current = room;
  inRoomRef.current = inRoom;
  if (room) lastKnownRoomRef.current = room;

  const pushToast = useCallback((message: string, level: ToastItem['level'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, level }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    const cid = getOrCreateClientId();
    setClientId(cid);
    const params = new URLSearchParams(window.location.search);
    const qRoom = params.get('room');
    if (qRoom) setInitialRoomId(formatRoomId(qRoom) || DEFAULT_ROOM_ID);

    try {
      const pName = window.localStorage.getItem('zibbi_name');
      const pAv = window.localStorage.getItem('zibbi_avatar');
      const pVip = Number(window.localStorage.getItem('zibbi_vip') || '0');
      const pFollow = JSON.parse(window.localStorage.getItem('zibbi_followed') || '[]') as string[];
      if (pName) setSavedName(pName);
      if (pAv) setSavedAvatar(pAv);
      if (Number.isFinite(pVip)) setSavedVip(pVip);
      if (Array.isArray(pFollow)) setFollowedRooms(pFollow);
    } catch {
      // Ignore storage errors
    }

    musicSynthRef.current = new MusicSynthEngine();
    bgSessionRef.current = new BackgroundSessionManager({
      onToggleMute: () => handleToggleSelfMuteRef.current(),
      onResumeAudio: () => {
        void handleEnableAudioRef.current();
      },
    });
    return () => {
      bgSessionRef.current?.stop();
      musicSynthRef.current?.stop();
      if (customAudioUrlRef.current) URL.revokeObjectURL(customAudioUrlRef.current);
      webrtcRef.current?.destroy();
      transportRef.current?.destroy();
    };
  }, []);

  const me: Participant | undefined = room && clientId ? room.participants[clientId] : undefined;
  const meRef = useRef<Participant | undefined>(me);
  meRef.current = me;
  if (me) lastKnownMeRef.current = me;

  useEffect(() => {
    if (sfxCooldownUntil <= Date.now() && slowCooldownUntil <= Date.now()) return;
    const iv = window.setInterval(() => setNowTick(Date.now()), 200);
    return () => window.clearInterval(iv);
  }, [sfxCooldownUntil, slowCooldownUntil]);

  const sfxCooldownLeftMs = Math.max(0, sfxCooldownUntil - nowTick);
  const slowModeLeftSec = Math.max(0, Math.ceil((slowCooldownUntil - nowTick) / 1000));

  const teardownRoom = useCallback((sendLeave = true) => {
    wasRemovedRef.current = true;
    inRoomRef.current = false;
    if (sendLeave && transportRef.current) {
      void transportRef.current.sendAction({ type: 'leave_room' }, true);
    }
    bgSessionRef.current?.stop();
    musicSynthRef.current?.stop();
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current.src = '';
    }
    webrtcRef.current?.destroy();
    webrtcRef.current = null;
    transportRef.current?.destroy();
    transportRef.current = null;
    lastKnownRoomRef.current = null;
    lastKnownMeRef.current = null;
    lastKnownPasscodeRef.current = undefined;
    setRoom(null);
    setInRoom(false);
    setMinimized(false);
    setModal(null);
    setMobComposerOpen(false);
    setMobShowStickers(false);
    setShowThemePopover(false);
    setLocalThemeOverride(null);
    setAutoChatEnabled(false);
    setAudioLevels({});
    setAudioDiagnostics(null);
    setLocalAudioModeOverride(null);
    setLocalAutoHqOverride(null);
    setActiveReactions([]);
    setVipBanner(null);
    setGiftBanner(null);
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // Ignore
    }
  }, []);

  const performSilentRejoin = useCallback(async (): Promise<boolean> => {
    if (!inRoomRef.current || wasRemovedRef.current || !transportRef.current) return false;
    const prevMe = meRef.current ?? lastKnownMeRef.current;
    const prevRoom = roomRef.current ?? lastKnownRoomRef.current;
    const res = await transportRef.current.sendAction(
      {
        type: 'join_room',
        name: prevMe?.name || savedNameRef.current || 'Guest',
        avatarId: prevMe?.avatarId || savedAvatarRef.current || 'nova',
        vipLevel: prevMe?.vipLevel ?? savedVipRef.current ?? 0,
        isSilentReconnect: true,
        passcode: lastKnownPasscodeRef.current,
        restore: {
          seatIndex: prevMe?.seatIndex ?? null,
          isSelfMuted: Boolean(prevMe?.isSelfMuted),
          roleHint: prevMe?.role,
          roomSettings: prevRoom
            ? {
                title: prevRoom.title,
                welcomeMessage: prevRoom.welcomeMessage,
                rules: prevRoom.rules,
                themeId: prevRoom.themeId,
                layout: prevRoom.layout,
                seatMode: prevRoom.seatMode,
                audioMode: prevRoom.audioMode,
                autoHqQuality: prevRoom.autoHqQuality,
                soundboardEnabledForGuests: prevRoom.soundboardEnabledForGuests,
                slowModeSec: prevRoom.slowModeSec,
                textChatMuted: prevRoom.textChatMuted,
                passcode: prevRoom.passcode ?? lastKnownPasscodeRef.current ?? null,
              }
            : undefined,
        },
      },
      true,
      { passcode: lastKnownPasscodeRef.current },
    );
    if (res.ok && res.room) {
      setRoom(res.room);
      return true;
    }
    return false;
  }, []);

  const handleServerEvent = useCallback(
    (ev: ServerEvent) => {
      switch (ev.type) {
        case 'reaction':
          setActiveReactions((prev) => [...prev.slice(-8), ev.reaction]);
          window.setTimeout(() => {
            setActiveReactions((prev) => prev.filter((r) => r.id !== ev.reaction.id));
          }, 2600);
          break;
        case 'soundboard':
          playSoundEffect(ev.sfx.effectId, sfxVolumeRef.current);
          pushToast(`${ev.sfx.userName} played ${ev.sfx.effectId}!`, 'info');
          break;
        case 'vip_entrance':
          setVipBanner(ev.entrance);
          window.setTimeout(() => {
            setVipBanner((cur) => (cur?.id === ev.entrance.id ? null : cur));
          }, 4000);
          break;
        case 'gift_banner':
          setGiftBanner(ev.gift);
          if (ev.gift.value >= 120 || ev.gift.count >= 5) {
            burstParticles([ev.gift.emoji, '✨', '💖', '🔥']);
          }
          window.setTimeout(() => {
            setGiftBanner((cur) => (cur?.id === ev.gift.id ? null : cur));
          }, 3800);
          break;
        case 'signal':
          void webrtcRef.current?.handleSignal(ev.signal);
          break;
        case 'invited_to_seat':
          if (ev.targetId === clientId) {
            pushToast(`${ev.byName} invited you to Seat ${ev.seatIndex === 0 ? 'Host' : ev.seatIndex}!`, 'success');
          }
          break;
        case 'kicked':
          if (ev.targetId === clientId) {
            wasRemovedRef.current = true;
            pushToast(`You were kicked from this room by ${ev.byName}.`, 'error');
            teardownRoom(false);
          }
          break;
        case 'banned':
          if (ev.targetId === clientId) {
            wasRemovedRef.current = true;
            pushToast(`You were banned from this room by ${ev.byName}.`, 'error');
            teardownRoom(false);
          }
          break;
        case 'error':
          pushToast(ev.message, 'warn');
          break;
      }
    },
    [clientId, pushToast, teardownRoom],
  );

  const handleJoin = useCallback(
    async (params: {
      name: string;
      avatarId: string;
      roomId: string;
      isCreate: boolean;
      vipLevel: number;
      passcode?: string;
      roomTitle?: string;
    }) => {
      setJoining(true);
      setJoinError(null);
      setRequiresPasscode(false);
      wasRemovedRef.current = false;
      lastKnownPasscodeRef.current = params.passcode;

      const unlocked = await resumeAudioContext();
      setAutoplayBlocked(!unlocked && isAudioSuspended());

      const cid = clientId === 'u_init' ? getOrCreateClientId() : clientId;
      setClientId(cid);
      setSavedName(params.name);
      setSavedAvatar(params.avatarId);
      setSavedVip(params.vipLevel);
      savedNameRef.current = params.name;
      savedAvatarRef.current = params.avatarId;
      savedVipRef.current = params.vipLevel;
      try {
        window.localStorage.setItem('zibbi_name', params.name);
        window.localStorage.setItem('zibbi_avatar', params.avatarId);
        window.localStorage.setItem('zibbi_vip', String(params.vipLevel));
      } catch {
        // Ignore
      }

      transportRef.current?.destroy();
      webrtcRef.current?.destroy();
      bgSessionRef.current?.stop();

      const targetRoomId = formatRoomId(params.roomId) || DEFAULT_ROOM_ID;
      // Prime mobile background audio session directly inside user tap gesture
      void bgSessionRef.current?.start({
        roomTitle: params.roomTitle || `Party Room ${targetRoomId}`,
        roomId: targetRoomId,
        isSeated: false,
        isMuted: false,
      });

      const transport = new RoomTransport(targetRoomId, cid, {
        onStatus: (s) => setConnStatus(s),
        onSnapshot: (snap) => setRoom(snap),
        onEvent: (ev) => handleServerEvent(ev),
        onNeedRejoin: performSilentRejoin,
        onWakeUp: () => {
          void resumeAudioContext();
          void bgSessionRef.current?.ensurePlaying();
          void webrtcRef.current?.onResumeFromBackground();
        },
      });
      transportRef.current = transport;

      const rtc = new WebRTCVoiceEngine({
        myId: cid,
        sendSignal: (sig) => transport.sendSignal(sig),
        onAutoplayBlocked: () => setAutoplayBlocked(true),
        onMicError: (msg) => pushToast(msg, 'warn'),
        onLevels: (lv) => setAudioLevels(lv),
        onDiagnostics: (diag) => setAudioDiagnostics(diag),
      });
      webrtcRef.current = rtc;
      await rtc.updateSettings({
        echoCancellation,
        noiseSuppression,
        autoGainControl,
        micDeviceId,
        outputDeviceId,
        voiceVolume,
        roomAudioMode: 'hq',
        autoHqQuality: true,
        studioEnhancer,
      });

      const res = await transport.sendAction(
        {
          type: 'join_room',
          name: params.name,
          avatarId: params.avatarId,
          vipLevel: params.vipLevel,
          isCreate: params.isCreate,
          title: params.roomTitle,
          passcode: params.passcode,
        },
        true,
        { passcode: params.passcode },
      );

      setJoining(false);
      if (!res.ok) {
        bgSessionRef.current?.stop();
        transport.destroy();
        rtc.destroy();
        transportRef.current = null;
        webrtcRef.current = null;
        if (res.code === 'PASSCODE_REQUIRED') {
          setRequiresPasscode(true);
        }
        setJoinError(res.error || 'Could not enter room.');
        return;
      }

      if (res.room) {
        setRoom(res.room);
        lastKnownRoomRef.current = res.room;
        await rtc.updateSettings({
          roomAudioMode: res.room.audioMode ?? 'hq',
          autoHqQuality: res.room.autoHqQuality ?? true,
        });
        bgSessionRef.current?.update({
          roomTitle: res.room.title,
          roomId: res.room.roomId,
          trackTitle: res.room.music.isPlaying ? res.room.music.trackTitle : undefined,
          isSeated: false,
          isMuted: false,
        });
      }
      inRoomRef.current = true;
      setInRoom(true);
      setMinimized(false);
      setClearedBeforeTs(0);
      setActiveTab('chat');
      setLocalThemeOverride(null);
      try {
        window.history.replaceState({}, '', `?room=${encodeURIComponent(targetRoomId)}`);
      } catch {
        // Ignore
      }
      const modeText = (res.room?.autoHqQuality ?? true)
        ? 'Auto-HD audio mode'
        : res.room?.audioMode === 'normal'
          ? 'Normal (24kHz) audio mode'
          : 'High Quality (48kHz) audio mode';
      pushToast(`Joined ${targetRoomId} in ${modeText}.`, 'success');
    },
    [
      autoGainControl,
      clientId,
      echoCancellation,
      handleServerEvent,
      micDeviceId,
      noiseSuppression,
      outputDeviceId,
      performSilentRejoin,
      pushToast,
      studioEnhancer,
      voiceVolume,
    ],
  );

  // Sync WebRTC peers
  const humanPeerIdsKey = useMemo(() => {
    if (!room) return '';
    return Object.values(room.participants)
      .filter((p) => !p.isBot && p.id !== clientId)
      .map((p) => p.id)
      .sort()
      .join(',');
  }, [room, clientId]);

  useEffect(() => {
    if (!inRoom || !webrtcRef.current) return;
    const ids = humanPeerIdsKey ? humanPeerIdsKey.split(',') : [];
    webrtcRef.current.syncPeers(ids);
  }, [humanPeerIdsKey, inRoom]);

  const isSeated = me?.seatIndex !== null && me?.seatIndex !== undefined;
  const isMuted = Boolean(me && (me.isSelfMuted || me.mutedByStaff));
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';
  const effectiveRoomAudioMode: AudioQualityMode = isDeputyOrOwner
    ? (room?.audioMode ?? 'hq')
    : (localAudioModeOverride ?? room?.audioMode ?? 'hq');
  const effectiveAutoHq: boolean = isDeputyOrOwner
    ? (room?.autoHqQuality ?? true)
    : (localAutoHqOverride ?? room?.autoHqQuality ?? true);

  // Global unlock listener for Web Audio, Studio FX & mobile background keepalive
  useEffect(() => {
    if (!inRoom) return;
    const unlock = () => {
      void resumeAudioContext().then((ok) => {
        if (ok) {
          setAutoplayBlocked(false);
          void webrtcRef.current?.onAudioUnlocked();
        }
      });
      void bgSessionRef.current?.ensurePlaying();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [inRoom]);

  // Keep Media Session metadata updated for Android/iOS lock-screen controls
  useEffect(() => {
    if (!inRoom || !room) return;
    const activeSpeaker = Object.values(room.participants).find((p) => {
      if (p.seatIndex === null) return false;
      if (p.isBot && p.botSpeaking) return true;
      return (audioLevels[p.id] ?? 0) > 0.1 && !p.isSelfMuted && !p.mutedByStaff;
    });
    bgSessionRef.current?.update({
      roomTitle: room.title,
      roomId: room.roomId,
      trackTitle: room.music.isPlaying ? room.music.trackTitle : undefined,
      activeSpeaker: activeSpeaker?.name,
      isSeated,
      isMuted,
    });
  }, [inRoom, room?.title, room?.roomId, room?.music.isPlaying, room?.music.trackTitle, isSeated, isMuted, audioLevels, room]);

  useEffect(() => {
    if (!inRoom || !webrtcRef.current) return;
    void webrtcRef.current.updateRoleAndMute(isSeated, isMuted);
  }, [inRoom, isSeated, isMuted]);

  useEffect(() => {
    musicSynthRef.current?.setVolume(musicVolume);
    if (customAudioRef.current) {
      customAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume));
    }
    void webrtcRef.current?.updateSettings({
      echoCancellation,
      noiseSuppression,
      autoGainControl,
      micDeviceId,
      outputDeviceId,
      voiceVolume,
      roomAudioMode: effectiveRoomAudioMode,
      autoHqQuality: effectiveAutoHq,
      studioEnhancer,
    });
  }, [
    autoGainControl,
    echoCancellation,
    effectiveAutoHq,
    effectiveRoomAudioMode,
    micDeviceId,
    musicVolume,
    noiseSuppression,
    outputDeviceId,
    studioEnhancer,
    voiceVolume,
  ]);

  // Smooth voice-reactive music ducking
  useEffect(() => {
    if (!inRoom || !room || !room.music.isPlaying || !musicDucking) {
      musicSynthRef.current?.setDucking(false);
      if (customAudioRef.current) {
        customAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume));
      }
      return;
    }
    const anyoneSpeaking = Object.values(room.participants).some(
      (p) =>
        p.seatIndex !== null &&
        !p.isSelfMuted &&
        !p.mutedByStaff &&
        (Boolean(p.isBot && p.botSpeaking) || (audioLevels[p.id] ?? 0) > 0.1),
    );
    musicSynthRef.current?.setDucking(anyoneSpeaking);
    if (customAudioRef.current) {
      customAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume * (anyoneSpeaking ? 0.48 : 1)));
    }
  }, [audioLevels, inRoom, musicDucking, musicVolume, room]);

  // Sync room music engine
  useEffect(() => {
    if (!inRoom || !room) {
      musicSynthRef.current?.stop();
      customAudioRef.current?.pause();
      return;
    }
    const { trackId, isPlaying, startedAt, offsetSec } = room.music;
    const elapsed = isPlaying ? offsetSec + Math.max(0, (Date.now() - startedAt) / 1000) : offsetSec;

    if (trackId.startsWith('custom:')) {
      musicSynthRef.current?.stop();
      const audio = customAudioRef.current;
      if (audio && audio.src) {
        if (Math.abs(audio.currentTime - elapsed) > 3) {
          audio.currentTime = Math.min(audio.duration || elapsed, elapsed);
        }
        if (isPlaying) {
          audio.play().catch(() => setAutoplayBlocked(true));
        } else {
          audio.pause();
        }
      }
      return;
    }

    customAudioRef.current?.pause();
    if (isPlaying) {
      if (!musicSynthRef.current?.isRunning(trackId)) {
        musicSynthRef.current?.setVolume(musicVolumeRef.current);
        musicSynthRef.current?.start(trackId, elapsed);
      }
    } else {
      musicSynthRef.current?.stop();
    }
  }, [inRoom, room?.music.trackId, room?.music.isPlaying, room?.music.startedAt, room?.music.offsetSec]); // eslint-disable-line react-hooks/exhaustive-deps

  const sendRoomAction = useCallback(
    async (action: RoomActionPayload['action']): Promise<RoomActionResult | undefined> => {
      if (!transportRef.current) return undefined;
      await resumeAudioContext();
      const res = await transportRef.current.sendAction(action);
      const latestMe = meRef.current;
      const latestRoom = roomRef.current;
      if (res.ok && action.type === 'play_sfx' && latestMe?.role !== 'owner' && latestMe?.role !== 'deputy' && latestMe?.role !== 'admin') {
        setSfxCooldownUntil(Date.now() + SOUNDBOARD_COOLDOWN_MS);
        setNowTick(Date.now());
      }
      if (res.ok && action.type === 'send_chat' && latestRoom && latestRoom.slowModeSec > 0 && latestMe?.role === 'member') {
        setSlowCooldownUntil(Date.now() + latestRoom.slowModeSec * 1000);
        setNowTick(Date.now());
      }
      if (res.ok && action.type === 'claim_red_envelope') {
        burstParticles(['🧧', '🪙', '✨']);
      }
      return res;
    },
    [],
  );

  const handleRoomAudioModeChange = useCallback(
    (patch: { audioMode?: AudioQualityMode; autoHqQuality?: boolean }) => {
      if (isDeputyOrOwner) {
        setLocalAudioModeOverride(null);
        setLocalAutoHqOverride(null);
        void sendRoomAction({ type: 'update_settings', ...patch });
        if (patch.audioMode) {
          pushToast(
            patch.audioMode === 'hq'
              ? 'Room audio switched to High Quality (48kHz HD Opus).'
              : 'Room audio switched to Normal Mode (24kHz Data Saver).',
            'success',
          );
        }
      } else {
        if (patch.audioMode !== undefined) setLocalAudioModeOverride(patch.audioMode);
        if (patch.autoHqQuality !== undefined) setLocalAutoHqOverride(patch.autoHqQuality);
        pushToast('Applied locally to your audio stream.', 'info');
      }
    },
    [isDeputyOrOwner, pushToast, sendRoomAction],
  );

  const handleThemePick = (themeId: ThemeId) => {
    if (me?.role === 'owner') {
      setLocalThemeOverride(null);
      void sendRoomAction({ type: 'update_settings', themeId });
    } else {
      setLocalThemeOverride(themeId);
    }
    setShowThemePopover(false);
  };

  useEffect(() => {
    if (!autoChatEnabled || !inRoom) return;
    const iv = window.setInterval(() => {
      void sendRoomAction({ type: 'simulate_bot_chat' });
    }, 6000);
    return () => window.clearInterval(iv);
  }, [autoChatEnabled, inRoom, sendRoomAction]);

  const handleToggleSelfMute = useCallback(() => {
    const currentMe = meRef.current;
    if (!currentMe || currentMe.seatIndex === null) {
      pushToast('Take a mic seat first to speak.', 'info');
      return;
    }
    if (currentMe.mutedByStaff) {
      pushToast('Your mic is muted by room staff.', 'warn');
      return;
    }
    const prevMuted = Boolean(currentMe.isSelfMuted);
    const nextMuted = !prevMuted;
    webrtcRef.current?.setImmediateMute(nextMuted);
    if (!nextMuted) {
      void webrtcRef.current?.ensureLiveMic();
    }
    void sendRoomAction({ type: 'toggle_self_mute', muted: nextMuted }).then((res) => {
      if (res && !res.ok) {
        webrtcRef.current?.setImmediateMute(prevMuted);
      }
    });
  }, [pushToast, sendRoomAction]);

  handleToggleSelfMuteRef.current = handleToggleSelfMute;

  // Desktop `M` shortcut
  useEffect(() => {
    if (!inRoom) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        handleToggleSelfMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleSelfMute, inRoom]);

  const handleEnableAudio = async () => {
    const ok = await resumeAudioContext();
    await bgSessionRef.current?.ensurePlaying();
    await webrtcRef.current?.onAudioUnlocked();
    if (customAudioRef.current && room?.music.isPlaying && room.music.trackId.startsWith('custom:')) {
      await customAudioRef.current.play().catch(() => {});
    }
    if (ok) {
      setAutoplayBlocked(false);
      pushToast('Live HD audio enabled!', 'success');
    }
  };
  handleEnableAudioRef.current = handleEnableAudio;

  const handleCopy = async (kind: 'id' | 'url') => {
    if (!room) return;
    const value =
      kind === 'id' ? room.roomId : `${window.location.origin}/?room=${encodeURIComponent(room.roomId)}`;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      pushToast(kind === 'id' ? `Copied Room ID: ${room.roomId}` : 'Copied invite URL!', 'success');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      pushToast(value, 'info');
    }
  };

  const handleToggleFollow = () => {
    if (!room) return;
    const next = followedRooms.includes(room.roomId)
      ? followedRooms.filter((id) => id !== room.roomId)
      : [...followedRooms, room.roomId];
    setFollowedRooms(next);
    try {
      window.localStorage.setItem('zibbi_followed', JSON.stringify(next));
    } catch {
      // Ignore
    }
    pushToast(next.includes(room.roomId) ? `Following ${room.roomId}` : `Unfollowed ${room.roomId}`, 'info');
  };

  const handleUploadLocalTrack = (file: File) => {
    if (customAudioUrlRef.current) URL.revokeObjectURL(customAudioUrlRef.current);
    const url = URL.createObjectURL(file);
    customAudioUrlRef.current = url;
    if (!customAudioRef.current) {
      customAudioRef.current = new Audio();
      customAudioRef.current.loop = true;
    }
    customAudioRef.current.src = url;
    customAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume));
    setCustomTrackName(file.name);
    void sendRoomAction({
      type: 'music_control',
      trackId: `custom:${file.name}`,
      trackTitle: file.name.replace(/\.[^/.]+$/, ''),
      trackArtist: 'Local Upload',
      isPlaying: true,
      offsetSec: 0,
      durationSec: 240,
    });
  };

  const handleSeatClick = (seat: SeatState, occupant: Participant | undefined) => {
    const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
    if (!occupant && !seat.locked && !isStaff && room?.seatMode === 'free' && me?.seatIndex === null) {
      void sendRoomAction({ type: 'take_seat', seatIndex: seat.index });
      return;
    }
    setSelectedSeatIndex(seat.index);
    setModal('seat');
  };

  const handleQuickPrimaryMicAction = () => {
    if (!room || !me) return;
    if (isSeated) {
      handleToggleSelfMute();
      return;
    }
    if (room.seatMode === 'approval' && me.role === 'member') {
      const inQueue = room.seatQueue.some((q) => q.userId === me.id);
      void sendRoomAction(inQueue ? { type: 'cancel_seat_request' } : { type: 'request_seat', preferredSeat: null });
      return;
    }
    const openSeat = room.seats.find(
      (s) => !s.locked && !s.occupantId && (s.index !== 0 || me.role === 'owner' || me.role === 'deputy'),
    );
    if (openSeat) {
      void sendRoomAction({ type: 'take_seat', seatIndex: openSeat.index });
    } else {
      pushToast('All mic seats are currently full or locked.', 'warn');
    }
  };

  const handleMobileChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = mobText.trim();
    if (!clean) return;
    void sendRoomAction({ type: 'send_chat', text: clean });
    setMobText('');
    setMobComposerOpen(false);
    setMobShowStickers(false);
  };

  const handleCreateQuickRoom = () => {
    const cleanName = savedName || me?.name || `Host${Math.floor(100 + Math.random() * 899)}`;
    const randCode = `ZIBBI-${Math.floor(1000 + Math.random() * 9000)}`;
    void handleJoin({
      name: cleanName,
      avatarId: savedAvatar || me?.avatarId || 'nova',
      roomId: randCode,
      isCreate: true,
      vipLevel: Math.max(savedVip, 6),
      roomTitle: `${cleanName}'s Neon Lounge`,
    });
  };

  // Show Lobby when not in room OR when minimized (live audio stays connected with FloatingMiniPlayer!)
  if (!inRoom || !room) {
    return (
      <EntryScreen
        initialRoomId={initialRoomId}
        initialName={savedName}
        initialAvatarId={savedAvatar}
        initialVipLevel={savedVip}
        joining={joining}
        error={joinError}
        requiresPasscode={requiresPasscode}
        onJoin={handleJoin}
      />
    );
  }

  const theme = getThemeConfig(localThemeOverride ?? room.themeId);
  const onlineCount = Object.keys(room.participants).length;
  const isFollowed = followedRooms.includes(room.roomId);
  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const canControlMusic = isStaff || isSeated;
  const selectedSeat = selectedSeatIndex !== null ? room.seats[selectedSeatIndex] : null;
  const selectedOccupant = selectedSeat?.occupantId ? room.participants[selectedSeat.occupantId] : undefined;
  const effectiveAudioMode = audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode);
  const audioModeLabel =
    effectiveAudioMode === 'hq' ? (effectiveAutoHq ? 'HD 48k AUTO' : 'HD 48k') : 'Normal 24k';

  if (minimized) {
    return (
      <EntryScreen
        initialRoomId={room.roomId}
        initialName={savedName || me?.name || ''}
        initialAvatarId={savedAvatar || me?.avatarId || 'nova'}
        initialVipLevel={savedVip}
        joining={joining}
        error={joinError}
        requiresPasscode={requiresPasscode}
        onJoin={(p) => {
          if (p.roomId === room.roomId) {
            setMinimized(false);
          } else {
            void handleJoin(p);
          }
        }}
        miniPlayer={
          <FloatingMiniPlayer
            room={room}
            me={me}
            audioLevels={audioLevels}
            onToggleMute={handleToggleSelfMute}
            onRestore={() => setMinimized(false)}
            onExit={() => teardownRoom(true)}
          />
        }
      />
    );
  }

  return (
    <div
      className="lounge-bg"
      style={{
        background: theme.bgGradient,
        ['--accent' as string]: theme.accent,
        ['--accent-2' as string]: theme.accentSecondary,
      }}
    >
      <div className="lounge-orb lounge-orb-1" />
      <div className="lounge-orb lounge-orb-2" />

      {/* Toast Stack */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.level}`}>
            {t.message}
          </div>
        ))}
      </div>

      <div className="room-shell">
        {/* ================= DESKTOP ZONE 1: LEFT SLIM RAIL (68px) ================= */}
        <aside className="desk-rail" aria-label="Primary navigation">
          <div className="rail-stack">
            <button
              type="button"
              className="rail-logo"
              onClick={() => setMinimized(true)}
              title="Minimize to Lobby (keep audio live)"
              aria-label="Zibbi home"
            >
              Z
            </button>
            <button
              type="button"
              className="rail-btn"
              onClick={() => setMinimized(true)}
              title="Browse Lobby"
              aria-label="Browse lobby"
            >
              <Home size={18} />
            </button>
            <button
              type="button"
              className="rail-btn"
              onClick={handleCreateQuickRoom}
              title="Create new room"
              aria-label="Create new room"
            >
              <Plus size={19} />
            </button>
            <button
              type="button"
              className={`rail-btn ${showThemePopover ? 'active' : ''}`}
              onClick={() => setShowThemePopover((v) => !v)}
              title="Room mood theme"
              aria-label="Room mood theme"
            >
              <Palette size={18} />
            </button>
            <button
              type="button"
              className="rail-btn"
              onClick={() => setModal('music')}
              title="Room music"
              aria-label="Room music"
            >
              <Music size={18} />
            </button>
            <button
              type="button"
              className="rail-btn"
              onClick={() => setModal('audio')}
              title="Audio settings"
              aria-label="Audio settings"
            >
              <Sliders size={18} />
            </button>
          </div>

          <button
            type="button"
            className="rail-btn demo-subtle"
            onClick={() => setModal('demo')}
            title="Demo / Simulation Lab"
            aria-label="Demo simulation lab"
          >
            <FlaskConical size={18} />
          </button>

          {showThemePopover && (
            <div className="theme-popover" role="menu" aria-label="Choose room mood">
              <div className="field-label" style={{ padding: '2px 6px 4px', marginBottom: 0 }}>
                Room Mood
              </div>
              {ROOM_THEMES.slice(0, 4).map((t) => {
                const isActive = (localThemeOverride ?? room.themeId) === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`theme-swatch-row ${isActive ? 'active' : ''}`}
                    onClick={() => handleThemePick(t.id)}
                  >
                    <span style={{ width: 18, height: 18, borderRadius: '50%', background: t.swatch, flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>{t.name}</span>
                    {isActive && <Check size={13} color="#34d399" />}
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* ================= MOBILE TOP HEADER (max 52px single row) ================= */}
        <header className="mob-header">
          <button
            type="button"
            className="mob-header-pill glass-pill"
            onClick={() => setModal('info')}
            aria-label="Room details and rules"
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: theme.swatch,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Mic size={14} color="#fff" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: 'var(--font-head)',
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#fff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  lineHeight: 1.15,
                }}
              >
                {room.title}
              </div>
              <div className="tabular-nums" style={{ fontSize: 10, color: 'rgba(226,232,240,0.68)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {room.roomId} • <span style={{ color: '#fde047', fontWeight: 700 }}>🔥 {room.heatScore}</span>
              </div>
            </div>
          </button>

          <div className="mob-header-actions">
            <button
              type="button"
              className="glass-pill tabular-nums"
              style={{
                height: 36,
                padding: '0 10px',
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11.5,
                fontWeight: 700,
                color: '#fff',
              }}
              onClick={() => setModal('participants')}
              aria-label="Participants"
            >
              <Users size={12} /> {onlineCount}
            </button>
            <button
              type="button"
              className="mob-icon-btn"
              onClick={() => setMinimized(true)}
              aria-label="Minimize room"
            >
              <Minimize2 size={14} />
            </button>
            <button
              type="button"
              className="mob-icon-btn"
              onClick={() => setModal('mobile_tools')}
              aria-label="Room menu"
            >
              <MoreHorizontal size={16} />
            </button>
            <button
              type="button"
              className="mob-icon-btn danger"
              onClick={() => teardownRoom(true)}
              aria-label="Exit room"
            >
              <LogOut size={14} />
            </button>
          </div>
        </header>

        {/* ================= DESKTOP ZONE 2: CENTER ATMOSPHERIC STAGE ================= */}
        <div className="room-center-col">
          {/* Desktop Floating Frosted-Glass Top Header */}
          <header className="desk-floating-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="header-id-pill glass-pill">
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: theme.swatch,
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Mic size={16} color="#fff" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h1 className="header-room-title">{room.title}</h1>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11, color: 'rgba(226,232,240,0.62)' }}>
                    <button
                      type="button"
                      onClick={() => handleCopy('id')}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'inherit', fontWeight: 600 }}
                      title="Copy Room ID"
                    >
                      {room.roomId} {copiedKey === 'id' ? <Check size={10} color="#34d399" /> : <Copy size={10} />}
                    </button>
                    <span>•</span>
                    <span className="tabular-nums" style={{ color: '#fde047', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Flame size={10} /> {room.heatScore.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className={isFollowed ? 'btn-gold' : 'glass-pill'}
                style={{
                  height: 34,
                  padding: '0 13px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  color: isFollowed ? '#1c0f00' : '#f1f5f9',
                }}
                onClick={handleToggleFollow}
              >
                <Heart size={12} fill={isFollowed ? 'currentColor' : 'none'} />
                {isFollowed ? 'Following' : 'Follow'}
              </button>

              <button
                type="button"
                className="glass-pill"
                style={{
                  height: 34,
                  padding: '0 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  color: '#f1f5f9',
                }}
                onClick={() => handleCopy('url')}
                title="Copy shareable invite URL"
              >
                {copiedKey === 'url' ? <Check size={12} color="#34d399" /> : <Link2 size={12} />}
                Invite
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
              <button
                type="button"
                className="glass-pill tabular-nums"
                style={{
                  height: 36,
                  padding: '0 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  color: '#fff',
                }}
                onClick={() => setActiveTab('participants')}
              >
                <Users size={13} /> {onlineCount}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModal('info')}
                aria-label="Room info and rules"
                title="Room Info & Rules"
              >
                <BookOpen size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMinimized(true)}
                aria-label="Minimize to mini-player"
                title="Minimize"
              >
                <Minimize2 size={15} />
              </button>
              <button
                type="button"
                className="icon-btn danger"
                onClick={() => teardownRoom(true)}
                aria-label="Exit room"
                title="Exit Room"
              >
                <LogOut size={15} />
              </button>
            </div>
          </header>

          {/* Status Banners (only shown when actually reconnecting or autoplay blocked) */}
          {(connStatus === 'reconnecting' || autoplayBlocked) && (
            <div style={{ padding: '4px 16px 0', display: 'flex', flexDirection: 'column', gap: 5, zIndex: 25, alignItems: 'center' }}>
              {connStatus === 'reconnecting' && (
                <div className="status-banner reconnect" role="status">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <WifiOff size={13} /> Reconnecting... state will restore automatically.
                  </span>
                </div>
              )}
              {autoplayBlocked && (
                <div className="status-banner audio" role="alert">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Volume2 size={13} /> Tap to enable live room audio.
                  </span>
                  <button type="button" className="btn-primary" style={{ padding: '3px 11px', fontSize: 11.5, borderRadius: 999 }} onClick={handleEnableAudio}>
                    Enable
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Non-blocking Floating VIP Entrance & Gift Combo Overlay Layer */}
          {(vipBanner || giftBanner) && (
            <div className="stage-overlay-layer">
              {vipBanner && (
                <div className="vip-entrance-banner" key={vipBanner.id}>
                  <AvatarSvg avatarId={vipBanner.avatarId} size={30} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 800, color: '#fef08a', letterSpacing: '0.07em' }}>
                      ★ {vipBanner.role !== 'member' ? vipBanner.role.toUpperCase() : `VIP ${vipBanner.vipLevel}`} ENTRANCE
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {vipBanner.userName} entered the lounge
                    </div>
                  </div>
                </div>
              )}
              {giftBanner && (
                <div className="gift-combo-banner" key={giftBanner.id}>
                  <span style={{ fontSize: 22, lineHeight: 1 }}>{giftBanner.emoji}</span>
                  <div style={{ minWidth: 0, lineHeight: 1.2 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {giftBanner.senderName} → {giftBanner.targetName}
                    </div>
                    <div style={{ fontSize: 10, color: '#fef3c7' }}>{giftBanner.name}</div>
                  </div>
                  <div className="tabular-nums" style={{ fontFamily: 'var(--font-head)', fontSize: 18, fontWeight: 800, color: '#fef08a', fontStyle: 'italic' }}>
                    ×{giftBanner.count}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void sendRoomAction({
                        type: 'send_gift',
                        giftId: 'rocket',
                        count: 1,
                        targetId: giftBanner.targetId,
                      })
                    }
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: '#fff',
                      color: '#db2777',
                      fontSize: 10,
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    COMBO!
                  </button>
                </div>
              )}
            </div>
          )}

          {/* BORDERLESS MULTI-SEAT STAGE */}
          <StageView
            room={room}
            me={me}
            audioLevels={audioLevels}
            activeReactions={activeReactions}
            onSeatClick={handleSeatClick}
            onVotePk={(side, amt) => void sendRoomAction({ type: 'vote_pk', side, amount: amt })}
            onStopPk={() => void sendRoomAction({ type: 'stop_pk' })}
            onOpenMusic={() => setModal('music')}
            onOpenInfo={() => setModal('info')}
          />

          {/* DESKTOP FLOATING CENTER DOCK */}
          <div className="floating-stage-dock" role="toolbar" aria-label="Stage controls">
            <button
              type="button"
              id="dock-mic-btn"
              className={`mic-cta-btn ${isSeated ? (isMuted ? 'muted' : 'live') : 'listener'}`}
              onClick={handleQuickPrimaryMicAction}
            >
              {isSeated ? (
                isMuted ? (
                  <>
                    <MicOff size={15} /> Muted (M)
                  </>
                ) : (
                  <>
                    <span className="live-mic-dot" /> Mic Live (M)
                  </>
                )
              ) : (
                <>
                  <Mic size={15} />
                  {room.seatMode === 'approval' && me?.role === 'member'
                    ? room.seatQueue.some((q) => q.userId === me.id)
                      ? 'Cancel Request'
                      : 'Request Seat'
                    : 'Take Mic'}
                </>
              )}
            </button>
            {isSeated && (
              <button
                type="button"
                className="dock-pill-btn"
                onClick={() => void sendRoomAction({ type: 'leave_seat' })}
              >
                Step Off
              </button>
            )}

            <div className="dock-divider" />

            <button type="button" className="dock-pill-btn" onClick={() => setModal('soundboard')}>
              <Sparkles size={14} color="#fde047" /> SFX & Reactions
            </button>
            <button type="button" className="dock-pill-btn" onClick={() => setModal('music')}>
              <Music size={14} color="#f472b6" /> {room.music.isPlaying ? 'Playing' : 'Music'}
            </button>
            <button type="button" className="dock-pill-btn" onClick={() => setModal('audio')}>
              <Sliders size={14} color="#38bdf8" /> Audio
            </button>

            <div className="dock-divider" />

            <button
              type="button"
              className="gift-cta"
              style={{ padding: '9px 16px', borderRadius: 999, fontSize: 12.5 }}
              onClick={() => {
                setGiftTargetId(undefined);
                setModal('gift');
              }}
            >
              <Gift size={15} /> Send Gift
            </button>
          </div>
        </div>

        {/* ================= DESKTOP ZONE 3: RIGHT FROSTED SIDEBAR (368px) ================= */}
        <aside className="room-side-col">
          <div className="side-tabs-wrap">
            <div className="side-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'chat'}
                className={`side-tab ${activeTab === 'chat' ? 'active' : ''}`}
                onClick={() => setActiveTab('chat')}
              >
                <MessageCircle size={12} /> Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'participants'}
                className={`side-tab ${activeTab === 'participants' ? 'active' : ''}`}
                onClick={() => setActiveTab('participants')}
              >
                People ({onlineCount})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'queue'}
                className={`side-tab ${activeTab === 'queue' ? 'active' : ''}`}
                onClick={() => setActiveTab('queue')}
              >
                Queue
                {room.seatQueue.length > 0 && (
                  <span style={{ background: '#ec4899', color: '#fff', borderRadius: 99, padding: '0 5px', fontSize: 9.5, fontWeight: 800 }}>
                    {room.seatQueue.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'settings'}
                className={`side-tab ${activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => setActiveTab('settings')}
              >
                Room
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {activeTab === 'chat' && (
              <ChatPanel
                room={room}
                me={me}
                clearedBeforeTs={clearedBeforeTs}
                slowModeLeftSec={slowModeLeftSec}
                prefillMention={prefillMention}
                onClearLocal={() => setClearedBeforeTs(Date.now())}
                onSendChat={(text) => void sendRoomAction({ type: 'send_chat', text })}
                onSendSticker={(stickerId) => void sendRoomAction({ type: 'send_sticker', stickerId })}
                onOpenGiftModal={() => {
                  setGiftTargetId(undefined);
                  setModal('gift');
                }}
                onDropEnvelope={(note, totalCoins, totalSlots) =>
                  void sendRoomAction({ type: 'drop_red_envelope', note, totalCoins, totalSlots })
                }
                onClaimEnvelope={(envelopeId) => void sendRoomAction({ type: 'claim_red_envelope', envelopeId })}
              />
            )}
            {activeTab === 'participants' && (
              <ParticipantsPanel
                room={room}
                me={me}
                onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
                onMention={(name) => {
                  setPrefillMention({ name, ts: Date.now() });
                  setActiveTab('chat');
                }}
              />
            )}
            {activeTab === 'queue' && (
              <SeatQueuePanel
                room={room}
                me={me}
                onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
              />
            )}
            {activeTab === 'settings' && (
              <RoomSettingsPanel
                room={room}
                me={me}
                onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
                onOpenDemoLab={() => setModal('demo')}
              />
            )}
          </div>
        </aside>

        {/* ================= MOBILE: TRANSLUCENT FADING LIVE CHAT ================= */}
        <div className="mob-chat-area">
          <ChatPanel
            room={room}
            me={me}
            compact
            clearedBeforeTs={clearedBeforeTs}
            slowModeLeftSec={slowModeLeftSec}
            onClearLocal={() => setClearedBeforeTs(Date.now())}
            onSendChat={(text) => void sendRoomAction({ type: 'send_chat', text })}
            onSendSticker={(stickerId) => void sendRoomAction({ type: 'send_sticker', stickerId })}
            onOpenGiftModal={() => {
              setGiftTargetId(undefined);
              setModal('gift');
            }}
            onDropEnvelope={(note, totalCoins, totalSlots) =>
              void sendRoomAction({ type: 'drop_red_envelope', note, totalCoins, totalSlots })
            }
            onClaimEnvelope={(envelopeId) => void sendRoomAction({ type: 'claim_red_envelope', envelopeId })}
          />
        </div>

        {/* ================= MOBILE: ONE UNIFIED BOTTOM BAR (58px) ================= */}
        <nav className="mob-bottom-dock" aria-label="Room controls">
          {mobComposerOpen ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
              {mobShowStickers && (
                <div
                  className="glass-panel"
                  style={{
                    borderRadius: 16,
                    padding: 8,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: 6,
                    maxHeight: 150,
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
                        void sendRoomAction({ type: 'send_sticker', stickerId: s.id });
                        setMobShowStickers(false);
                        setMobComposerOpen(false);
                      }}
                    >
                      <span className={`stk-${s.anim}`} style={{ fontSize: 20 }}>
                        {s.emoji}
                      </span>
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              )}
              <form onSubmit={handleMobileChatSubmit} className="mob-composer-expanded">
                <button
                  type="button"
                  onClick={() => setMobShowStickers((v) => !v)}
                  style={{ width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', color: mobShowStickers ? '#f0abfc' : 'rgba(255,255,255,0.75)', flexShrink: 0 }}
                  aria-label="Stickers"
                >
                  <Smile size={18} />
                </button>
                <input
                  autoFocus
                  type="text"
                  maxLength={280}
                  value={mobText}
                  onChange={(e) => setMobText(e.target.value)}
                  placeholder="Say something nice or @mention..."
                  style={{
                    flex: 1,
                    background: 'transparent',
                    border: 'none',
                    outline: 'none',
                    fontSize: 13,
                    color: '#fff',
                    minWidth: 0,
                  }}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={!mobText.trim()}
                  style={{ height: 34, padding: '0 12px', borderRadius: 999, fontSize: 12 }}
                >
                  <Send size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobComposerOpen(false);
                    setMobShowStickers(false);
                  }}
                  style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.1)', display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,0.75)', flexShrink: 0 }}
                  aria-label="Close chat input"
                >
                  <X size={14} />
                </button>
              </form>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="mob-say-hi-pill glass-pill"
                onClick={() => setMobComposerOpen(true)}
              >
                <MessageCircle size={15} />
                <span>Say hi...</span>
              </button>
              <button
                type="button"
                className={`mob-dock-circle ${isSeated ? (isMuted ? 'mic-muted' : 'mic-live') : 'mic-listener'}`}
                onClick={handleQuickPrimaryMicAction}
                aria-label={isSeated ? (isMuted ? 'Unmute mic' : 'Mute mic') : 'Take mic seat'}
              >
                {isSeated ? isMuted ? <MicOff size={18} /> : <Mic size={18} /> : <Mic size={18} />}
              </button>
              <button
                type="button"
                className="mob-dock-circle glass-pill"
                onClick={() => setModal('soundboard')}
                aria-label="Reactions and soundboard"
              >
                <Sparkles size={18} color="#fde047" />
              </button>
              <button
                type="button"
                className="mob-dock-circle gift-cta"
                onClick={() => {
                  setGiftTargetId(undefined);
                  setModal('gift');
                }}
                aria-label="Send gift"
              >
                <Gift size={18} />
              </button>
              <button
                type="button"
                className="mob-dock-circle glass-pill"
                onClick={() => setModal('mobile_tools')}
                aria-label="Room tools"
              >
                <Menu size={18} />
                {room.seatQueue.length > 0 && <span className="badge-dot">{room.seatQueue.length}</span>}
              </button>
            </>
          )}
        </nav>
      </div>

      {/* ================= MODALS & MOBILE BOTTOM SHEETS ================= */}
      {modal === 'gift' && (
        <GiftModal
          room={room}
          initialTargetId={giftTargetId}
          onSendGift={(giftId, count, targetId) => void sendRoomAction({ type: 'send_gift', giftId, count, targetId })}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'info' && (
        <RoomInfoModal
          room={room}
          connStatus={connStatus}
          audioModeLabel={audioModeLabel}
          isFollowed={isFollowed}
          copiedKey={copiedKey}
          onCopy={handleCopy}
          onToggleFollow={handleToggleFollow}
          onOpenRules={() => setModal('rules')}
          onOpenAudio={() => setModal('audio')}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'music' && (
        <MusicModal
          room={room}
          canControl={canControlMusic}
          voiceVolume={voiceVolume}
          musicVolume={musicVolume}
          customTrackName={customTrackName}
          onVoiceVolume={setVoiceVolume}
          onMusicVolume={setMusicVolume}
          onControlMusic={(patch) => void sendRoomAction({ type: 'music_control', ...patch })}
          onUploadLocalFile={handleUploadLocalTrack}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'soundboard' && (
        <SoundboardModal
          room={room}
          me={me}
          cooldownLeftMs={sfxCooldownLeftMs}
          onPlaySfx={(effectId: SoundEffectId) => void sendRoomAction({ type: 'play_sfx', effectId })}
          onSeatReaction={(kind: ReactionKind) => void sendRoomAction({ type: 'seat_reaction', kind })}
          onToggleGuestSfx={(enabled) =>
            void sendRoomAction({ type: 'update_settings', soundboardEnabledForGuests: enabled })
          }
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'audio' && (
        <AudioSettingsModal
          roomAudioMode={effectiveRoomAudioMode}
          autoHqQuality={effectiveAutoHq}
          canEditRoomMode={isDeputyOrOwner}
          diagnostics={audioDiagnostics}
          micLevel={audioLevels[clientId] ?? 0}
          echoCancellation={echoCancellation}
          noiseSuppression={noiseSuppression}
          autoGainControl={autoGainControl}
          studioEnhancer={studioEnhancer}
          musicDucking={musicDucking}
          micDeviceId={micDeviceId}
          outputDeviceId={outputDeviceId}
          voiceVolume={voiceVolume}
          musicVolume={musicVolume}
          sfxVolume={sfxVolume}
          onRoomAudioModeChange={handleRoomAudioModeChange}
          onChange={(patch) => {
            if (typeof patch.echoCancellation === 'boolean') setEchoCancellation(patch.echoCancellation);
            if (typeof patch.noiseSuppression === 'boolean') setNoiseSuppression(patch.noiseSuppression);
            if (typeof patch.autoGainControl === 'boolean') setAutoGainControl(patch.autoGainControl);
            if (typeof patch.studioEnhancer === 'boolean') setStudioEnhancer(patch.studioEnhancer);
            if (typeof patch.musicDucking === 'boolean') setMusicDucking(patch.musicDucking);
            if (typeof patch.micDeviceId === 'string') setMicDeviceId(patch.micDeviceId);
            if (typeof patch.outputDeviceId === 'string') setOutputDeviceId(patch.outputDeviceId);
            if (typeof patch.voiceVolume === 'number') setVoiceVolume(patch.voiceVolume);
            if (typeof patch.musicVolume === 'number') setMusicVolume(patch.musicVolume);
            if (typeof patch.sfxVolume === 'number') setSfxVolume(patch.sfxVolume);
          }}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'rules' && (
        <RulesModal
          room={room}
          canEdit={isStaff}
          onSave={(welcomeMessage, rules) =>
            void sendRoomAction({ type: 'update_settings', welcomeMessage, rules })
          }
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'demo' && (
        <DemoLabModal
          room={room}
          autoChatEnabled={autoChatEnabled}
          onToggleAutoChat={() => setAutoChatEnabled((v) => !v)}
          onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'seat' && selectedSeat && (
        <SeatActionModal
          room={room}
          seat={selectedSeat}
          occupant={selectedOccupant}
          me={me}
          onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
          onToggleSelfMute={handleToggleSelfMute}
          onSendGift={(giftId, count, targetId) => void sendRoomAction({ type: 'send_gift', giftId, count, targetId })}
          onClose={() => setModal(null)}
        />
      )}

      {modal === 'mobile_tools' && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Room tools">
            <div className="modal-header">
              <h3><Settings size={16} color="#e879f9" /> Room Tools</h3>
              <button type="button" className="icon-btn" onClick={() => setModal(null)} aria-label="Close"><X size={16} /></button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {[
                  { label: 'Music', icon: <Music size={19} color="#f472b6" />, act: () => setModal('music') },
                  { label: 'Audio', icon: <Sliders size={19} color="#38bdf8" />, act: () => setModal('audio') },
                  { label: `Queue (${room.seatQueue.length})`, icon: <Users size={19} color="#a78bfa" />, act: () => setModal('queue') },
                  { label: 'Room Admin', icon: <Settings size={19} color="#e2e8f0" />, act: () => setModal('settings') },
                  { label: 'Rules', icon: <BookOpen size={19} color="#fde047" />, act: () => setModal('rules') },
                  {
                    label: 'Clear Chat',
                    icon: <Trash2 size={19} color="#fda4af" />,
                    act: () => {
                      setClearedBeforeTs(Date.now());
                      setModal(null);
                      pushToast('Chat cleared locally.', 'info');
                    },
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="list-card"
                    style={{
                      flexDirection: 'column',
                      justifyContent: 'center',
                      gap: 6,
                      padding: '13px 6px',
                      minHeight: 74,
                      cursor: 'pointer',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                    onClick={item.act}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {isSeated && (
                <button
                  type="button"
                  className="btn-danger"
                  style={{ height: 44 }}
                  onClick={() => {
                    void sendRoomAction({ type: 'leave_seat' });
                    setModal(null);
                  }}
                >
                  Step Off Mic Seat
                </button>
              )}

              <button
                type="button"
                className="btn-ghost"
                style={{
                  height: 44,
                  background: 'rgba(245,158,11,0.12)',
                  borderColor: 'rgba(251,191,36,0.34)',
                  color: '#fde68a',
                  fontWeight: 700,
                }}
                onClick={() => setModal('demo')}
              >
                <FlaskConical size={15} /> Open Demo Lab Simulator
              </button>
            </div>
          </div>
        </div>
      )}

      {(modal === 'participants' || modal === 'queue' || modal === 'settings') && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={modal} style={{ height: '76dvh' }}>
            <div className="modal-header">
              <h3 style={{ textTransform: 'capitalize' }}>
                {modal === 'participants' ? `People (${onlineCount})` : modal === 'queue' ? `Seat Queue (${room.seatQueue.length})` : 'Room Settings'}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setModal(null)} aria-label="Close"><X size={16} /></button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              {modal === 'participants' && (
                <ParticipantsPanel
                  room={room}
                  me={me}
                  onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
                  onMention={(name) => {
                    setPrefillMention({ name, ts: Date.now() });
                    setModal(null);
                    setMobComposerOpen(true);
                  }}
                />
              )}
              {modal === 'queue' && (
                <SeatQueuePanel
                  room={room}
                  me={me}
                  onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
                />
              )}
              {modal === 'settings' && (
                <RoomSettingsPanel
                  room={room}
                  me={me}
                  onAction={(act) => void sendRoomAction(act as RoomActionPayload['action'])}
                  onOpenDemoLab={() => setModal('demo')}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
