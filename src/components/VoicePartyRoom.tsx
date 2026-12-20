'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Flame,
  FlaskConical,
  Heart,
  Link2,
  LogOut,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Radio,
  Settings,
  Sliders,
  Sparkles,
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
import { RoomTransport } from '@/lib/client/room-transport';
import { WebRTCVoiceEngine, type AudioDiagnostics } from '@/lib/client/webrtc-engine';
import {
  DEFAULT_ROOM_ID,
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
  RoomSnapshot,
  SeatReactionEvent,
  SeatState,
  ServerEvent,
  SoundEffectId,
  VipEntranceEvent,
} from '@/lib/types';
import {
  AudioSettingsModal,
  DemoLabModal,
  MusicModal,
  RulesModal,
  SeatActionModal,
  SoundboardModal,
} from './AudioModals';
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
  const customAudioRef = useRef<HTMLAudioElement | null>(null);
  const customAudioUrlRef = useRef<string | null>(null);
  const musicVolumeRef = useRef(musicVolume);
  musicVolumeRef.current = musicVolume;
  const sfxVolumeRef = useRef(sfxVolume);
  sfxVolumeRef.current = sfxVolume;

  const pushToast = useCallback((message: string, level: ToastItem['level'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, level }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  // Load client identity & preferences on mount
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
    return () => {
      musicSynthRef.current?.stop();
      if (customAudioUrlRef.current) URL.revokeObjectURL(customAudioUrlRef.current);
      webrtcRef.current?.destroy();
      transportRef.current?.destroy();
    };
  }, []);

  const me: Participant | undefined = room && clientId ? room.participants[clientId] : undefined;

  // Cooldown ticker when needed
  useEffect(() => {
    if (sfxCooldownUntil <= Date.now() && slowCooldownUntil <= Date.now()) return;
    const iv = window.setInterval(() => setNowTick(Date.now()), 200);
    return () => window.clearInterval(iv);
  }, [sfxCooldownUntil, slowCooldownUntil]);

  const sfxCooldownLeftMs = Math.max(0, sfxCooldownUntil - nowTick);
  const slowModeLeftSec = Math.max(0, Math.ceil((slowCooldownUntil - nowTick) / 1000));

  const teardownRoom = useCallback((sendLeave = true) => {
    if (sendLeave && transportRef.current) {
      void transportRef.current.sendAction({ type: 'leave_room' }, true);
    }
    musicSynthRef.current?.stop();
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current.src = '';
    }
    webrtcRef.current?.destroy();
    webrtcRef.current = null;
    transportRef.current?.destroy();
    transportRef.current = null;
    setRoom(null);
    setInRoom(false);
    setMinimized(false);
    setModal(null);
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

  const handleServerEvent = useCallback(
    (ev: ServerEvent) => {
      switch (ev.type) {
        case 'reaction':
          setActiveReactions((prev) => [...prev.slice(-8), ev.reaction]);
          window.setTimeout(() => {
            setActiveReactions((prev) => prev.filter((r) => r.id !== ev.reaction.id));
          }, 2700);
          break;
        case 'soundboard':
          playSoundEffect(ev.sfx.effectId, sfxVolumeRef.current);
          pushToast(`${ev.sfx.userName} played ${ev.sfx.effectId}!`, 'info');
          break;
        case 'vip_entrance':
          setVipBanner(ev.entrance);
          window.setTimeout(() => {
            setVipBanner((cur) => (cur?.id === ev.entrance.id ? null : cur));
          }, 4200);
          break;
        case 'gift_banner':
          setGiftBanner(ev.gift);
          window.setTimeout(() => {
            setGiftBanner((cur) => (cur?.id === ev.gift.id ? null : cur));
          }, 3700);
          break;
        case 'signal':
          void webrtcRef.current?.handleSignal(ev.signal);
          break;
        case 'invited_to_seat':
          if (ev.targetId === clientId) {
            pushToast(`${ev.byName} invited you onto Seat ${ev.seatIndex === 0 ? 'Host' : ev.seatIndex}!`, 'success');
          }
          break;
        case 'kicked':
          if (ev.targetId === clientId) {
            pushToast(`You were kicked from this room by ${ev.byName}.`, 'error');
            teardownRoom(false);
          }
          break;
        case 'banned':
          if (ev.targetId === clientId) {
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

      // Unlock Web Audio on explicit user click gesture
      const unlocked = await resumeAudioContext();
      setAutoplayBlocked(!unlocked && isAudioSuspended());

      const cid = clientId === 'u_init' ? getOrCreateClientId() : clientId;
      setClientId(cid);
      setSavedName(params.name);
      setSavedAvatar(params.avatarId);
      setSavedVip(params.vipLevel);
      try {
        window.localStorage.setItem('zibbi_name', params.name);
        window.localStorage.setItem('zibbi_avatar', params.avatarId);
        window.localStorage.setItem('zibbi_vip', String(params.vipLevel));
      } catch {
        // Ignore
      }

      // Clean previous session if any
      transportRef.current?.destroy();
      webrtcRef.current?.destroy();

      const targetRoomId = formatRoomId(params.roomId) || DEFAULT_ROOM_ID;
      const transport = new RoomTransport(targetRoomId, cid, {
        onStatus: (s) => setConnStatus(s),
        onSnapshot: (snap) => setRoom(snap),
        onEvent: (ev) => handleServerEvent(ev),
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

      if (res.room) setRoom(res.room);
      setInRoom(true);
      setClearedBeforeTs(0);
      setActiveTab('chat');
      try {
        window.history.replaceState({}, '', `?room=${encodeURIComponent(targetRoomId)}`);
      } catch {
        // Ignore
      }
      pushToast(`Joined ${targetRoomId} in Auto-HD audio mode. Tap any open seat to speak!`, 'success');
    },
    [
      autoGainControl,
      clientId,
      echoCancellation,
      handleServerEvent,
      micDeviceId,
      noiseSuppression,
      outputDeviceId,
      pushToast,
      studioEnhancer,
      voiceVolume,
    ],
  );

  // Sync WebRTC peers whenever human participant list changes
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

  // Strict Audio Role Separation: activate mic ONLY when seated!
  const isSeated = me?.seatIndex !== null && me?.seatIndex !== undefined;
  const isMuted = Boolean(me && (me.isSelfMuted || me.mutedByStaff));
  const isDeputyOrOwner = me?.role === 'owner' || me?.role === 'deputy';
  const effectiveRoomAudioMode: AudioQualityMode = isDeputyOrOwner
    ? (room?.audioMode ?? 'hq')
    : (localAudioModeOverride ?? room?.audioMode ?? 'hq');
  const effectiveAutoHq: boolean = isDeputyOrOwner
    ? (room?.autoHqQuality ?? true)
    : (localAutoHqOverride ?? room?.autoHqQuality ?? true);

  // Resume AudioContext & wake Studio FX / remote audios on any user interaction inside room
  useEffect(() => {
    if (!inRoom) return;
    const unlock = () => {
      void resumeAudioContext().then((ok) => {
        if (ok) {
          setAutoplayBlocked(false);
          void webrtcRef.current?.onAudioUnlocked();
        }
      });
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [inRoom]);

  useEffect(() => {
    if (!inRoom || !webrtcRef.current) return;
    void webrtcRef.current.updateRoleAndMute(isSeated, isMuted);
  }, [inRoom, isSeated, isMuted]);

  // Sync audio processing settings & room audio quality mode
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

  // Auto music ducking when seated speakers are actively speaking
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

  // Sync room music playback engine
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
    async (action: RoomActionPayload['action']) => {
      if (!transportRef.current) return;
      await resumeAudioContext();
      const res = await transportRef.current.sendAction(action);
      if (res.ok && action.type === 'play_sfx' && me?.role !== 'owner' && me?.role !== 'deputy' && me?.role !== 'admin') {
        setSfxCooldownUntil(Date.now() + SOUNDBOARD_COOLDOWN_MS);
        setNowTick(Date.now());
      }
      if (res.ok && action.type === 'send_chat' && room && room.slowModeSec > 0 && me?.role === 'member') {
        setSlowCooldownUntil(Date.now() + room.slowModeSec * 1000);
        setNowTick(Date.now());
      }
    },
    [me?.role, room],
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
        pushToast('Applied locally to your audio stream (Host controls room default).', 'info');
      }
    },
    [isDeputyOrOwner, pushToast, sendRoomAction],
  );

  // Auto-Chatter Simulation Loop (Demo Lab)
  useEffect(() => {
    if (!autoChatEnabled || !inRoom) return;
    const iv = window.setInterval(() => {
      void sendRoomAction({ type: 'simulate_bot_chat' });
    }, 6000);
    return () => window.clearInterval(iv);
  }, [autoChatEnabled, inRoom, sendRoomAction]);

  const handleToggleSelfMute = useCallback(() => {
    if (!me || me.seatIndex === null) {
      pushToast('Take a mic seat first to speak.', 'info');
      return;
    }
    if (me.mutedByStaff) {
      pushToast('Your mic is currently muted by room staff.', 'warn');
      return;
    }
    const nextMuted = !me.isSelfMuted;
    // Instant local hardware/processed mute before server round-trip
    webrtcRef.current?.setImmediateMute(nextMuted);
    void sendRoomAction({ type: 'toggle_self_mute', muted: nextMuted });
  }, [me, pushToast, sendRoomAction]);

  // Desktop keyboard shortcut `M` to mute/unmute when not typing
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
    await webrtcRef.current?.onAudioUnlocked();
    if (customAudioRef.current && room?.music.isPlaying && room.music.trackId.startsWith('custom:')) {
      await customAudioRef.current.play().catch(() => {});
    }
    if (ok) {
      setAutoplayBlocked(false);
      pushToast('Live HD audio enabled!', 'success');
    }
  };

  const handleCopy = async (kind: 'id' | 'url') => {
    if (!room) return;
    const value =
      kind === 'id' ? room.roomId : `${window.location.origin}/?room=${encodeURIComponent(room.roomId)}`;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      pushToast(kind === 'id' ? `Copied Room ID: ${room.roomId}` : 'Copied direct invite URL!', 'success');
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
      // Fast 1-tap join open seat for frictionless mobile UX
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

  const theme = getThemeConfig(room.themeId);
  const onlineCount = Object.keys(room.participants).length;
  const isFollowed = followedRooms.includes(room.roomId);
  const isStaff = me?.role === 'owner' || me?.role === 'deputy' || me?.role === 'admin';
  const canControlMusic = isStaff || isSeated;
  const selectedSeat = selectedSeatIndex !== null ? room.seats[selectedSeatIndex] : null;
  const selectedOccupant = selectedSeat?.occupantId ? room.participants[selectedSeat.occupantId] : undefined;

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
      <div className="lounge-orb lounge-orb-3" />

      {/* Toast Stack */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast-item ${t.level}`}>
            {t.message}
          </div>
        ))}
      </div>

      {/* When Minimized: Keep room engine alive, render sleek resting lounge + persistent Floating Mini-Player */}
      {minimized ? (
        <main className="entry-scroll">
          <div className="entry-card glass-panel" style={{ textAlign: 'center', maxWidth: 420 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#6ee7b7', letterSpacing: '0.08em', marginBottom: 8 }}>
              ● ROOM RUNNING IN BACKGROUND
            </div>
            <h2 style={{ fontFamily: 'var(--font-head)', fontSize: 22, marginBottom: 6 }}>{room.title}</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 18 }}>
              Live voice audio, microphone capture, music playback, and real-time sync stay connected while minimized.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button type="button" className="btn-primary" onClick={() => setMinimized(false)}>
                Return to Stage
              </button>
              <button type="button" className="btn-danger" onClick={() => teardownRoom(true)}>
                Exit Room
              </button>
            </div>
          </div>
          <FloatingMiniPlayer
            room={room}
            me={me}
            audioLevels={audioLevels}
            onToggleMute={handleToggleSelfMute}
            onRestore={() => setMinimized(false)}
            onExit={() => teardownRoom(true)}
          />
        </main>
      ) : (
        <div className="room-shell">
          {/* ROOM HEADER */}
          <header className="room-header glass-panel">
            <div className="header-row-top">
              <div className="header-left">
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 11,
                    background: theme.swatch,
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Mic size={18} color="#fff" />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h1 className="header-room-title">{room.title}</h1>
                  <div className="header-meta-row header-meta-desktop">
                    <button
                      type="button"
                      className="meta-pill"
                      onClick={() => handleCopy('id')}
                      title="Copy Room ID"
                    >
                      {copiedKey === 'id' ? <Check size={10} color="#34d399" /> : <Copy size={10} />}
                      {room.roomId}
                    </button>
                    <button
                      type="button"
                      className="meta-pill"
                      onClick={() => handleCopy('url')}
                      title="Copy shareable invite link"
                    >
                      {copiedKey === 'url' ? <Check size={10} color="#34d399" /> : <Link2 size={10} />}
                      <span>Invite</span>
                    </button>
                    <span className="meta-pill heat" title="Live Room Heat / Charm Score">
                      <Flame size={10} /> {room.heatScore}
                    </span>
                    <button
                      type="button"
                      className="meta-pill online"
                      onClick={() => setActiveTab('participants')}
                      title="View online participants"
                    >
                      <Users size={10} /> {onlineCount}
                    </button>
                  </div>
                </div>
              </div>

              <div className="header-actions">
                <button
                  type="button"
                  className={`icon-btn ${isFollowed ? 'active' : ''}`}
                  onClick={handleToggleFollow}
                  aria-label={isFollowed ? 'Unfollow room' : 'Follow room'}
                  title={isFollowed ? 'Following room' : 'Follow room'}
                >
                  <Heart size={15} fill={isFollowed ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setModal('rules')}
                  aria-label="Room rules board"
                  title="Room Rules"
                >
                  <BookOpen size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn gold-active"
                  onClick={() => setModal('demo')}
                  aria-label="Demo simulation controls"
                  title="Demo / Simulation Lab"
                >
                  <FlaskConical size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimize to mini-player"
                  title="Minimize to Mini-Player"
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
            </div>

            <div className="header-meta-row header-meta-mobile">
              <button
                type="button"
                className="meta-pill"
                onClick={() => handleCopy('id')}
                title="Copy Room ID"
              >
                {copiedKey === 'id' ? <Check size={10} color="#34d399" /> : <Copy size={10} />}
                {room.roomId}
              </button>
              <button
                type="button"
                className="meta-pill"
                onClick={() => handleCopy('url')}
                title="Copy shareable invite link"
              >
                {copiedKey === 'url' ? <Check size={10} color="#34d399" /> : <Link2 size={10} />}
                <span>Invite</span>
              </button>
              <span className="meta-pill heat" title="Live Room Heat / Charm Score">
                <Flame size={10} /> {room.heatScore}
              </span>
              <button
                type="button"
                className="meta-pill online"
                onClick={() => setModal('participants')}
                title="View online participants"
              >
                <Users size={10} /> {onlineCount}
              </button>
              <button
                type="button"
                className={`meta-pill ${(audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode)) === 'hq' ? 'audio-hq' : 'audio-normal'}`}
                onClick={() => setModal('audio')}
                title="Room audio quality mode (tap to change)"
              >
                {(audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode)) === 'hq' ? (
                  <Sparkles size={10} />
                ) : (
                  <Radio size={10} />
                )}
                {(audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode)) === 'hq'
                  ? effectiveAutoHq
                    ? 'HD AUTO'
                    : 'HD 48k'
                  : 'Normal'}
              </button>
            </div>
          </header>

          {/* Status Banners: Reconnecting / Autoplay */}
          <div style={{ padding: '0 14px', maxWidth: 1620, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 5, marginTop: connStatus === 'reconnecting' || autoplayBlocked ? 6 : 0 }}>
            {connStatus === 'reconnecting' && (
              <div className="status-banner reconnect" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <WifiOff size={14} /> Reconnecting to live room... state will sync automatically.
                </span>
              </div>
            )}
            {autoplayBlocked && (
              <div className="status-banner audio" role="alert">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Volume2 size={14} /> Tap to enable live room audio playback.
                </span>
                <button type="button" className="btn-primary" style={{ padding: '4px 12px', fontSize: 12 }} onClick={handleEnableAudio}>
                  Enable Audio
                </button>
              </div>
            )}
          </div>

          {/* MAIN RESPONSIVE 2-PANEL (Desktop) / STACKED (Mobile) */}
          <div className="room-main-grid">
            {/* LEFT / CENTER STAGE COLUMN */}
            <div className="room-stage-col">
              <StageView
                room={room}
                me={me}
                audioLevels={audioLevels}
                activeReactions={activeReactions}
                vipBanner={vipBanner}
                giftBanner={giftBanner}
                onSeatClick={handleSeatClick}
                onVotePk={(side, amt) => void sendRoomAction({ type: 'vote_pk', side, amount: amt })}
                onStopPk={() => void sendRoomAction({ type: 'stop_pk' })}
                onClearEventBanner={() => void sendRoomAction({ type: 'clear_event_banner' })}
              />

              {/* DESKTOP STAGE DOCK */}
              <div className="stage-dock glass-panel">
                <div className="dock-group">
                  <button
                    type="button"
                    id="dock-mic-btn"
                    className={`mic-cta-btn ${isSeated ? (isMuted ? 'muted' : 'live') : 'listener'}`}
                    onClick={handleQuickPrimaryMicAction}
                  >
                    {isSeated ? (isMuted ? <MicOff size={16} /> : <Mic size={16} />) : <Mic size={16} />}
                    {isSeated
                      ? isMuted
                        ? 'Unmute (M)'
                        : 'Mic Live (M)'
                      : room.seatMode === 'approval' && me?.role === 'member'
                        ? room.seatQueue.some((q) => q.userId === me.id)
                          ? 'Cancel Request'
                          : 'Request Seat'
                        : 'Take Mic Seat'}
                  </button>
                  {isSeated && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => void sendRoomAction({ type: 'leave_seat' })}
                    >
                      Step Off
                    </button>
                  )}
                </div>

                <div className="dock-group">
                  <button type="button" className="btn-ghost" onClick={() => setModal('soundboard')}>
                    <Sparkles size={15} color="#fde047" /> Reactions & SFX
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setModal('music')}>
                    <Music size={15} color="#f472b6" />
                    {room.music.isPlaying ? 'Playing' : 'Music'}
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setModal('audio')}>
                    <Sliders size={15} color="#22d3ee" /> Audio Settings
                  </button>
                </div>

                <div className="dock-group">
                  <button
                    type="button"
                    className={`meta-pill ${(audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode)) === 'hq' ? 'audio-hq' : 'audio-normal'}`}
                    onClick={() => setModal('audio')}
                    title="Click to switch between Normal & High Quality audio modes"
                  >
                    {(audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode)) === 'hq' ? (
                      <Sparkles size={10} />
                    ) : (
                      <Radio size={10} />
                    )}
                    {(audioDiagnostics?.effectiveMode ?? (effectiveAutoHq ? 'hq' : effectiveRoomAudioMode)) === 'hq'
                      ? effectiveAutoHq
                        ? 'HD 48k AUTO'
                        : 'HD 48k'
                      : 'Normal 24k'}
                  </button>
                  <span
                    className="meta-pill"
                    style={{
                      color:
                        connStatus === 'ws'
                          ? '#6ee7b7'
                          : connStatus === 'polling'
                            ? '#bae6fd'
                            : '#fde68a',
                    }}
                    title="Realtime transport status"
                  >
                    ● {connStatus === 'ws' ? 'Live WS' : connStatus === 'polling' ? 'Live Sync' : connStatus}
                  </span>
                </div>
              </div>

              {/* MOBILE SEMI-TRANSPARENT CHAT OVERLAY */}
              <div className="mobile-chat-overlay">
                <ChatPanel
                  room={room}
                  me={me}
                  compact
                  clearedBeforeTs={clearedBeforeTs}
                  slowModeLeftSec={slowModeLeftSec}
                  prefillMention={prefillMention}
                  onClearLocal={() => setClearedBeforeTs(Date.now())}
                  onSendChat={(text) => void sendRoomAction({ type: 'send_chat', text })}
                  onSendSticker={(stickerId) => void sendRoomAction({ type: 'send_sticker', stickerId })}
                  onSendGift={(giftId, count, targetId) => void sendRoomAction({ type: 'send_gift', giftId, count, targetId })}
                  onDropEnvelope={(note, totalCoins, totalSlots) =>
                    void sendRoomAction({ type: 'drop_red_envelope', note, totalCoins, totalSlots })
                  }
                  onClaimEnvelope={(envelopeId) => void sendRoomAction({ type: 'claim_red_envelope', envelopeId })}
                />
              </div>
            </div>

            {/* DESKTOP RIGHT PANEL */}
            <aside className="room-side-col glass-panel">
              <div className="side-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'chat'}
                  className={`side-tab ${activeTab === 'chat' ? 'active' : ''}`}
                  onClick={() => setActiveTab('chat')}
                >
                  <MessageCircle size={13} /> Chat
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'participants'}
                  className={`side-tab ${activeTab === 'participants' ? 'active' : ''}`}
                  onClick={() => setActiveTab('participants')}
                >
                  <Users size={13} /> {onlineCount}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'queue'}
                  className={`side-tab ${activeTab === 'queue' ? 'active' : ''}`}
                  onClick={() => setActiveTab('queue')}
                >
                  Queue
                  {room.seatQueue.length > 0 && <span className="badge-dot" style={{ position: 'static', marginLeft: 3 }}>{room.seatQueue.length}</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'settings'}
                  className={`side-tab ${activeTab === 'settings' ? 'active' : ''}`}
                  onClick={() => setActiveTab('settings')}
                >
                  <Settings size={13} /> Room
                </button>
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
                    onSendGift={(giftId, count, targetId) => void sendRoomAction({ type: 'send_gift', giftId, count, targetId })}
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
          </div>

          {/* MOBILE FIXED BOTTOM CONTROL BAR */}
          <nav className="mobile-bottom-bar" aria-label="Room controls">
            <button
              type="button"
              className={`mic-cta-btn ${isSeated ? (isMuted ? 'muted' : 'live') : 'listener'}`}
              style={{ flex: 1, justifyContent: 'center', padding: '10px 8px', fontSize: 12.5 }}
              onClick={handleQuickPrimaryMicAction}
            >
              {isSeated ? (isMuted ? <MicOff size={15} /> : <Mic size={15} />) : <Mic size={15} />}
              {isSeated ? (isMuted ? 'Unmute' : 'Live') : 'Take Mic'}
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 42, height: 42 }}
              onClick={() => setModal('soundboard')}
              aria-label="Reactions and soundboard"
            >
              <Sparkles size={18} color="#fde047" />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 42, height: 42 }}
              onClick={() => setModal('music')}
              aria-label="Room music"
            >
              <Music size={18} color="#f472b6" />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 42, height: 42 }}
              onClick={() => setModal('audio')}
              aria-label="Audio settings"
            >
              <Sliders size={18} color="#22d3ee" />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 42, height: 42 }}
              onClick={() => setModal('mobile_tools')}
              aria-label="Room tools"
            >
              <Settings size={18} />
              {room.seatQueue.length > 0 && <span className="badge-dot">{room.seatQueue.length}</span>}
            </button>
          </nav>
        </div>
      )}

      {/* MODALS / MOBILE BOTTOM SHEETS */}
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
              <h3><Settings size={16} /> Room Tools</h3>
              <button type="button" className="icon-btn" onClick={() => setModal(null)} aria-label="Close"><X size={16} /></button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button type="button" className="btn-ghost" onClick={() => setModal('participants')}>
                  <Users size={15} /> Participants ({onlineCount})
                </button>
                <button type="button" className="btn-ghost" onClick={() => setModal('queue')}>
                  Seat Queue ({room.seatQueue.length})
                </button>
                <button type="button" className="btn-ghost" onClick={() => setModal('settings')}>
                  <Settings size={15} /> Room Settings
                </button>
                <button type="button" className="btn-ghost" onClick={() => setModal('rules')}>
                  <BookOpen size={15} /> Rules Board
                </button>
                <button type="button" className="btn-gold" onClick={() => setModal('demo')}>
                  <FlaskConical size={15} /> Demo Lab
                </button>
                <button type="button" className="btn-ghost" onClick={() => { setModal(null); setMinimized(true); }}>
                  <Minimize2 size={15} /> Minimize
                </button>
              </div>
              {isSeated && (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    void sendRoomAction({ type: 'leave_seat' });
                    setModal(null);
                  }}
                >
                  Step Off Mic Seat
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {(modal === 'participants' || modal === 'queue' || modal === 'settings') && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={modal} style={{ height: '74dvh' }}>
            <div className="modal-header">
              <h3 style={{ textTransform: 'capitalize' }}>
                {modal === 'participants' ? `Participants (${onlineCount})` : modal === 'queue' ? `Seat Queue (${room.seatQueue.length})` : 'Room Settings'}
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
