import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, BellRing, Search, X } from 'lucide-react';
import { BottomPlayerDock } from './components/BottomPlayerDock';
import { FeaturesPanel } from './components/FeaturesPanel';
import { LibraryViews } from './components/LibraryViews';
import { MusicoletNavTabs } from './components/MusicoletNavTabs';
import { NowPlayingArtView } from './components/NowPlayingArtView';
import { StatsWindow } from './components/StatsWindow';
import { TopFeatureBar } from './components/TopFeatureBar';
import {
  COVER_MIDNIGHT_ECHOES,
  INITIAL_PLAYLISTS,
  INITIAL_QUEUES,
  INITIAL_TRACKS,
  INITIAL_WALLPAPERS,
} from './data/libraryData';
import {
  ClockReminderItem,
  ClockSettings,
  EqSettings,
  FeatureSection,
  NavTab,
  Playlist,
  QueueSlot,
  RepeatMode,
  Track,
  TrackListeningStat,
  VisualizerMode,
  WallpaperAppearance,
  WallpaperPreset,
} from './types/music';
import { audioEngine } from './utils/audioEngine';
import {
  autoBuildAudiobookPlaylists,
  compareTracksNumerically,
  extractAudiobookSeries,
} from './utils/audiobookPlaylist';
import {
  extractAudioMetadata,
  ExtractedAudioMeta,
  isSupportedDirectAudioFile,
} from './utils/audioMetadata';
import { parseAudiobookPackages } from './utils/bookPackageParser';
import {
  ensureAndroidMediaPermission,
  isNativeAndroid,
  stopAndroidMediaNotification,
  subscribeAndroidMediaActions,
  syncAndroidClockAlarms,
  syncAndroidMediaNotification,
} from './utils/androidMediaControls';
import {
  CrossPlatformPermissionStatus,
  dispatchClockReminderNotification,
  formatClockTime,
  getWebNotificationStatus,
  requestCrossPlatformNotificationPermission,
  stopAlarmLoop,
} from './utils/clockReminders';
import { applyCaveAccentColor } from './utils/colorUtils';
import {
  buildTrackFingerprint,
  clearUploadedMediaKeepSettings,
  deleteTracksFromStorage,
  deleteWallpaperFromStorage,
  getLocalDateKey,
  getLooseFingerprintFromFingerprint,
  getSavedTrackPosition,
  getTrackListeningStat,
  loadClockSettings,
  loadListeningStats,
  loadPersistedPlayerState,
  loadSavedPositions,
  loadStoredTracks,
  loadStoredWallpapers,
  persistClockSettings,
  persistListeningStats,
  persistPositions,
  savePersistedPlayerState,
  saveTrackToStorage,
  saveWallpaperToStorage,
  updateStoredTrackMetadata,
} from './utils/playbackStorage';

export default function App() {
  const initialSavedState = useMemo(() => loadPersistedPlayerState(), []);
  const initialPositions = useMemo(() => loadSavedPositions(), []);
  const initialStats = useMemo(() => loadListeningStats(), []);

  const [tracks, setTracks] = useState<Track[]>(INITIAL_TRACKS);
  const [queues, setQueues] = useState<QueueSlot[]>(() =>
    initialSavedState?.queues?.length ? initialSavedState.queues : INITIAL_QUEUES
  );
  const [activeQueueId, setActiveQueueId] = useState<string>(() => {
    const qs = initialSavedState?.queues?.length ? initialSavedState.queues : INITIAL_QUEUES;
    const savedId = initialSavedState?.activeQueueId;
    return qs.some((q) => q.id === savedId) ? savedId! : qs[0].id;
  });
  const [playlists, setPlaylists] = useState<Playlist[]>(() =>
    Array.isArray(initialSavedState?.playlists) ? initialSavedState.playlists : INITIAL_PLAYLISTS
  );

  const [activeTab, setActiveTab] = useState<NavTab>('queue');
  const [searchQuery, setSearchQuery] = useState('');

  // Playback state & exact-moment position memory (hours, minutes, exact seconds)
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(
    () => initialSavedState?.lastTrackId ?? null
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [savedPositions, setSavedPositions] = useState<Record<string, number>>(initialPositions);
  const [listeningStats, setListeningStats] =
    useState<Record<string, TrackListeningStat>>(initialStats);
  const [volume, setVolume] = useState(() =>
    typeof initialSavedState?.volume === 'number' ? initialSavedState.volume : 0.78
  );
  const [isMuted, setIsMuted] = useState(() => Boolean(initialSavedState?.isMuted));
  const [playbackRate, setPlaybackRate] = useState(() =>
    typeof initialSavedState?.playbackRate === 'number' ? initialSavedState.playbackRate : 1.0
  );
  const [shuffle, setShuffle] = useState(() => Boolean(initialSavedState?.shuffle));
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(
    () => initialSavedState?.repeatMode ?? 'all'
  );

  // Bill's Cave features state (rendered inside unified main window)
  const [activeFeatureSection, setActiveFeatureSection] = useState<FeatureSection>('all');
  const [zenMode, setZenMode] = useState(true);
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const [importNotice, setImportNotice] = useState<{
    type: 'info' | 'error';
    text: string;
  } | null>(null);
  const [inspectingTrackId, setInspectingTrackId] = useState<string | null>(null);
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>(
    () => initialSavedState?.visualizerMode ?? 'bars'
  );
  const [visualizerSensitivity, setVisualizerSensitivity] = useState<number>(() =>
    typeof initialSavedState?.visualizerSensitivity === 'number'
      ? initialSavedState.visualizerSensitivity
      : 1.1
  );
  const [visualizerColor, setVisualizerColor] = useState<string>(
    () => initialSavedState?.visualizerColor ?? '#f59e0b'
  );
  const [visualizerDensity, setVisualizerDensity] = useState<number>(() =>
    typeof initialSavedState?.visualizerDensity === 'number'
      ? initialSavedState.visualizerDensity
      : 44
  );
  const [visualizerGlow, setVisualizerGlow] = useState<boolean>(() =>
    typeof initialSavedState?.visualizerGlow === 'boolean'
      ? initialSavedState.visualizerGlow
      : true
  );
  const [syncAccentColor, setSyncAccentColor] = useState<boolean>(() =>
    typeof initialSavedState?.syncAccentColor === 'boolean'
      ? initialSavedState.syncAccentColor
      : true
  );

  // Background ambient loop state (rain, storm, songs under audiobook)
  const [bgTrackId, setBgTrackId] = useState<string | null>(
    () => initialSavedState?.bgTrackId ?? null
  );
  const [bgPlaying, setBgPlaying] = useState(false);
  const [bgVolume, setBgVolume] = useState(() =>
    typeof initialSavedState?.bgVolume === 'number' ? initialSavedState.bgVolume : 0.28
  );
  const [bgLoop, setBgLoop] = useState(() =>
    typeof initialSavedState?.bgLoop === 'boolean' ? initialSavedState.bgLoop : true
  );

  // Cloak Access state
  const [cloakPin, setCloakPin] = useState<string>(() => {
    try {
      return localStorage.getItem('bills-cave-cloak-pin') ?? '';
    } catch {
      return '';
    }
  });
  const [cloakUnlocked, setCloakUnlocked] = useState(false);

  // Clock & Hour Reminder state (PC + Android)
  const [now, setNow] = useState<Date>(() => new Date());
  const [clockSettings, setClockSettings] = useState<ClockSettings>(() => loadClockSettings());
  const [notificationPermission, setNotificationPermission] = useState<CrossPlatformPermissionStatus>(
    () => (isNativeAndroid() ? 'default' : getWebNotificationStatus())
  );
  const [activeClockAlert, setActiveClockAlert] = useState<{
    id: string;
    title: string;
    body: string;
    timeLabel: string;
    kind: 'hourly' | 'alarm';
    pauseAudio: boolean;
  } | null>(null);
  const clockSettingsRef = useRef(clockSettings);
  clockSettingsRef.current = clockSettings;
  const firedSlotsRef = useRef<Set<string>>(new Set());
  const snoozedAlertRef = useRef<{
    id: string;
    title: string;
    body: string;
    triggerAtMs: number;
    pauseAudio: boolean;
  } | null>(null);

  const [eqSettings, setEqSettings] = useState<EqSettings>(
    () =>
      initialSavedState?.eqSettings ?? {
        bands: [0, 0, 0, 0, 0],
        preset: 'Flat',
        caveReverb: false,
      }
  );

  const [wallpapers, setWallpapers] = useState<WallpaperPreset[]>(INITIAL_WALLPAPERS);
  const [appearance, setAppearance] = useState<WallpaperAppearance>(
    () =>
      initialSavedState?.appearance ?? {
        selectedId: INITIAL_WALLPAPERS[0].id,
        dimmer: 16,
        blur: 0,
        panelOpacity: 44,
      }
  );

  const [sleepRemaining, setSleepRemaining] = useState<number | null>(null);
  const [storageHydrated, setStorageHydrated] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cloakFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const playlistFileInputRef = useRef<HTMLInputElement | null>(null);
  const targetPlaylistIdRef = useRef<string | null>(null);
  const positionsRef = useRef<Record<string, number>>(initialPositions);
  const statsRef = useRef<Record<string, TrackListeningStat>>(initialStats);
  const activeListenAnchorRef = useRef<{
    trackId: string;
    startedAtMs: number;
    sessionCounted: boolean;
  } | null>(null);
  const lastPersistTickRef = useRef<number>(0);
  const lastStatsPersistTickRef = useRef<number>(0);
  const lastAndroidSyncRef = useRef<number>(0);

  // Public visible tracks exclude cloaked songs unless explicitly restored
  const visibleTracks = useMemo(() => tracks.filter((t) => !t.isCloaked), [tracks]);
  const cloakedTracks = useMemo(() => tracks.filter((t) => Boolean(t.isCloaked)), [tracks]);

  const stateRef = useRef({
    tracks,
    visibleTracks,
    queues,
    activeQueueId,
    currentTrackId,
    currentTime,
    isPlaying,
    shuffle,
    repeatMode,
  });
  stateRef.current = {
    tracks,
    visibleTracks,
    queues,
    activeQueueId,
    currentTrackId,
    currentTime,
    isPlaying,
    shuffle,
    repeatMode,
  };

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) ?? null,
    [tracks, currentTrackId]
  );

  const inspectingTrack = useMemo(
    () => tracks.find((t) => t.id === inspectingTrackId) ?? null,
    [tracks, inspectingTrackId]
  );

  const bgTrack = useMemo(
    () => tracks.find((t) => t.id === bgTrackId) ?? null,
    [tracks, bgTrackId]
  );

  const prevTrackIdRef = useRef<string | null>(currentTrackId);
  useEffect(() => {
    if (
      inspectingTrackId &&
      prevTrackIdRef.current &&
      inspectingTrackId === prevTrackIdRef.current &&
      currentTrackId &&
      currentTrackId !== prevTrackIdRef.current
    ) {
      setInspectingTrackId(currentTrackId);
    }
    prevTrackIdRef.current = currentTrackId;
  }, [currentTrackId, inspectingTrackId]);

  const activeWallpaper = useMemo(
    () => wallpapers.find((w) => w.id === appearance.selectedId) ?? wallpapers[0],
    [wallpapers, appearance.selectedId]
  );

  const savePositionForTrack = useCallback(
    (track: Track | null, seconds: number, force = false) => {
      if (!track) return;
      const now = Date.now();
      if (!force && now - lastPersistTickRef.current < 500) {
        return;
      }
      lastPersistTickRef.current = now;

      const clamped =
        seconds <= 0.25
          ? 0
          : track.duration > 0 && seconds >= track.duration - 0.5
            ? 0
            : Number(seconds.toFixed(2));

      const looseKey = getLooseFingerprintFromFingerprint(track.fingerprint);
      const next = { ...positionsRef.current };
      if (clamped === 0) {
        delete next[track.id];
        if (track.fingerprint) delete next[track.fingerprint];
        if (looseKey) delete next[looseKey];
      } else {
        next[track.id] = clamped;
        if (track.fingerprint) next[track.fingerprint] = clamped;
        if (looseKey) next[looseKey] = clamped;
      }

      positionsRef.current = next;
      setSavedPositions(next);
      persistPositions(next);
    },
    []
  );

  const flushListeningTime = useCallback((forcePersist = false) => {
    const anchor = activeListenAnchorRef.current;
    if (!anchor) return;
    const track = stateRef.current.tracks.find((t) => t.id === anchor.trackId);
    if (!track) return;

    const now = Date.now();
    const rawDelta = (now - anchor.startedAtMs) / 1000;
    const deltaSec = Math.max(0, Math.min(43200, rawDelta));
    anchor.startedAtMs = now;

    if (deltaSec < 0.25 && anchor.sessionCounted) {
      return;
    }

    const existing = getTrackListeningStat(statsRef.current, track);
    const todayKey = getLocalDateKey(now);
    const nextDaily = { ...(existing.dailySeconds ?? {}) };
    if (deltaSec > 0) {
      nextDaily[todayKey] = Number(((nextDaily[todayKey] ?? 0) + deltaSec).toFixed(2));
    }

    const updatedStat: TrackListeningStat = {
      secondsSpent: Number((existing.secondsSpent + deltaSec).toFixed(2)),
      sessions: existing.sessions + (anchor.sessionCounted ? 0 : 1),
      lastListenedAt: now,
      dailySeconds: nextDaily,
    };
    anchor.sessionCounted = true;

    const looseKey = getLooseFingerprintFromFingerprint(track.fingerprint);
    const nextStats: Record<string, TrackListeningStat> = {
      ...statsRef.current,
      [track.id]: updatedStat,
    };
    if (track.fingerprint) {
      nextStats[track.fingerprint] = updatedStat;
    }
    if (looseKey) {
      nextStats[looseKey] = updatedStat;
    }

    statsRef.current = nextStats;
    setListeningStats(nextStats);

    if (forcePersist || now - lastStatsPersistTickRef.current >= 3000) {
      lastStatsPersistTickRef.current = now;
      persistListeningStats(nextStats);
    }
  }, []);

  // Hydrate persisted audio library, custom wallpapers, and exact resume position on startup
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      const [storedTracks, storedWallpapers] = await Promise.all([
        loadStoredTracks(),
        loadStoredWallpapers(),
      ]);
      if (cancelled) return;

      if (storedWallpapers.length > 0) {
        setWallpapers([...INITIAL_WALLPAPERS, ...storedWallpapers]);
      }

      audioEngine.setEqBands(eqSettings.bands);
      audioEngine.setCaveReverb(eqSettings.caveReverb);
      audioEngine.setVolume(isMuted ? 0 : volume);
      audioEngine.setPlaybackRate(playbackRate);
      audioEngine.setBackgroundVolume(bgVolume);
      audioEngine.setBackgroundLoop(bgLoop);
      audioEngine.setBackgroundEndedCallback(() => setBgPlaying(false));

      if (storedTracks.length > 0) {
        const existingIds = new Set(stateRef.current.tracks.map((t) => t.id));
        const mergedTracks =
          stateRef.current.tracks.length === 0
            ? storedTracks
            : [...stateRef.current.tracks, ...storedTracks.filter((t) => !existingIds.has(t.id))];

        setTracks(mergedTracks);
        setPlaylists((prevPl) => autoBuildAudiobookPlaylists(mergedTracks, prevPl));

        // Ensure restored visible tracks aren't stranded outside every queue
        setQueues((prev) => {
          const base = prev.length > 0 ? prev : INITIAL_QUEUES;
          const queuedIds = new Set(base.flatMap((q) => q.trackIds));
          const missingIds = storedTracks
            .filter((t) => !t.isCloaked && !queuedIds.has(t.id))
            .map((t) => t.id);
          if (missingIds.length === 0) return base;
          const targetId = base.some((q) => q.id === stateRef.current.activeQueueId)
            ? stateRef.current.activeQueueId
            : base[0].id;
          return base.map((q) =>
            q.id === targetId ? { ...q, trackIds: [...missingIds, ...q.trackIds] } : q
          );
        });

        // Do not clobber if the user already imported/started playing a track before hydration completed
        if (!stateRef.current.currentTrackId) {
          const preferredId = initialSavedState?.lastTrackId;
          const restoredTrack =
            storedTracks.find((t) => t.id === preferredId) ??
            storedTracks.find((t) => !t.isCloaked) ??
            storedTracks[0];

          if (restoredTrack) {
            const resumeAt = getSavedTrackPosition(positionsRef.current, restoredTrack);
            setCurrentTrackId(restoredTrack.id);
            setCurrentTime(resumeAt);
            void audioEngine.loadTrack(restoredTrack, resumeAt, false);
          }
        }
      }

      setStorageHydrated(true);
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync global CSS accent tokens with chosen visualizer color
  useEffect(() => {
    applyCaveAccentColor(visualizerColor, syncAccentColor);
  }, [visualizerColor, syncAccentColor]);

  // Persist player preferences, queues, playlists, and active track ID
  useEffect(() => {
    if (!storageHydrated) return;
    savePersistedPlayerState({
      lastTrackId: currentTrackId,
      lastTrackPosition: currentTrackId ? (positionsRef.current[currentTrackId] ?? 0) : 0,
      activeQueueId,
      queues,
      playlists,
      volume,
      isMuted,
      playbackRate,
      shuffle,
      repeatMode,
      eqSettings,
      appearance,
      bgTrackId,
      bgVolume,
      bgLoop,
      visualizerMode,
      visualizerSensitivity,
      visualizerColor,
      visualizerDensity,
      visualizerGlow,
      syncAccentColor,
    });
  }, [
    storageHydrated,
    currentTrackId,
    isPlaying,
    activeQueueId,
    queues,
    playlists,
    volume,
    isMuted,
    playbackRate,
    shuffle,
    repeatMode,
    eqSettings,
    appearance,
    bgTrackId,
    bgVolume,
    bgLoop,
    visualizerMode,
    visualizerSensitivity,
    visualizerColor,
    visualizerDensity,
    visualizerGlow,
    syncAccentColor,
  ]);

  // Accumulate real-time listening stats while audio is playing
  useEffect(() => {
    if (!isPlaying || !currentTrackId) {
      flushListeningTime(true);
      activeListenAnchorRef.current = null;
      return;
    }

    if (
      activeListenAnchorRef.current &&
      activeListenAnchorRef.current.trackId !== currentTrackId
    ) {
      flushListeningTime(true);
    }

    activeListenAnchorRef.current = {
      trackId: currentTrackId,
      startedAtMs: Date.now(),
      sessionCounted: false,
    };

    const intervalId = window.setInterval(() => {
      if (audioEngine.isActivelyPlaying()) {
        flushListeningTime(false);
      } else if (activeListenAnchorRef.current) {
        // Keep anchor fresh without counting stalled/paused wall time
        activeListenAnchorRef.current.startedAtMs = Date.now();
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      flushListeningTime(true);
      activeListenAnchorRef.current = null;
    };
  }, [isPlaying, currentTrackId, flushListeningTime]);

  // Flush exact moment left when page/app hides or closes
  useEffect(() => {
    const flushCurrentMoment = () => {
      const active = stateRef.current.tracks.find(
        (t) => t.id === stateRef.current.currentTrackId
      );
      if (active) {
        const exactTime = audioEngine.getCurrentTime();
        savePositionForTrack(active, exactTime, true);
      }
      flushListeningTime(true);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushCurrentMoment();
      }
    };

    window.addEventListener('pagehide', flushCurrentMoment);
    window.addEventListener('beforeunload', flushCurrentMoment);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushCurrentMoment);
      window.removeEventListener('beforeunload', flushCurrentMoment);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [savePositionForTrack, flushListeningTime]);

  const playTrackById = useCallback(
    (
      trackId: string,
      queueIdOverride?: string,
      queueIdx?: number,
      options?: { restart?: boolean }
    ) => {
      const target = stateRef.current.tracks.find((t) => t.id === trackId);
      if (!target) return;

      // Save outgoing track's exact second before switching
      if (stateRef.current.currentTrackId && stateRef.current.currentTrackId !== target.id) {
        const prevTrack = stateRef.current.tracks.find(
          (t) => t.id === stateRef.current.currentTrackId
        );
        if (prevTrack) {
          savePositionForTrack(prevTrack, audioEngine.getCurrentTime(), true);
        }
      }

      const startAt = options?.restart
        ? 0
        : getSavedTrackPosition(positionsRef.current, target);

      setCurrentTrackId(target.id);
      setCurrentTime(startAt);
      setIsPlaying(true);

      if (queueIdOverride !== undefined && queueIdx !== undefined) {
        setQueues((prev) =>
          prev.map((q) => (q.id === queueIdOverride ? { ...q, currentIndex: queueIdx } : q))
        );
      }

      if (isNativeAndroid()) {
        void ensureAndroidMediaPermission();
      }
      void audioEngine.playTrack(target, startAt);
    },
    [savePositionForTrack]
  );

  const advanceQueue = useCallback(
    (fromNaturalEnd: boolean) => {
      const {
        tracks: allTracks,
        queues: qs,
        activeQueueId: qId,
        shuffle: isShuffle,
        repeatMode: repeat,
        visibleTracks: vis,
        currentTrackId: activeId,
      } = stateRef.current;

      const finishedTrack = allTracks.find((t) => t.id === activeId) ?? null;
      if (fromNaturalEnd && finishedTrack) {
        savePositionForTrack(finishedTrack, 0, true);
      } else if (!fromNaturalEnd && finishedTrack) {
        savePositionForTrack(finishedTrack, audioEngine.getCurrentTime(), true);
      }

      const visSet = new Set(vis.map((t) => t.id));
      const queue = qs.find((q) => q.id === qId);
      const playableIds = queue ? queue.trackIds.filter((id) => visSet.has(id)) : [];
      if (!queue || playableIds.length === 0) {
        setIsPlaying(false);
        return;
      }

      if (repeat === 'one' && activeId) {
        playTrackById(activeId, queue.id, queue.currentIndex, { restart: fromNaturalEnd });
        return;
      }

      const currentPos = Math.max(0, playableIds.indexOf(activeId ?? playableIds[0]));
      let nextPos = currentPos + 1;

      if (isShuffle && playableIds.length > 1) {
        let randPos = currentPos;
        while (randPos === currentPos) {
          randPos = Math.floor(Math.random() * playableIds.length);
        }
        nextPos = randPos;
      } else if (nextPos >= playableIds.length) {
        if (repeat === 'all') {
          nextPos = 0;
        } else {
          setIsPlaying(false);
          audioEngine.pause();
          return;
        }
      }

      const nextId = playableIds[nextPos];
      if (nextId) {
        const rawIdx = queue.trackIds.indexOf(nextId);
        playTrackById(nextId, queue.id, rawIdx >= 0 ? rawIdx : 0, {
          restart: fromNaturalEnd && nextId === activeId,
        });
      }
    },
    [playTrackById, savePositionForTrack]
  );

  const handleNext = useCallback(() => {
    advanceQueue(false);
  }, [advanceQueue]);

  const handlePrev = useCallback(() => {
    if (currentTime > 3) {
      audioEngine.seek(0);
      setCurrentTime(0);
      savePositionForTrack(currentTrack, 0, true);
      return;
    }
    const visSet = new Set(visibleTracks.map((t) => t.id));
    const queue = queues.find((q) => q.id === activeQueueId);
    const playableIds = queue ? queue.trackIds.filter((id) => visSet.has(id)) : [];
    if (!queue || playableIds.length === 0) return;

    const currentPos = Math.max(0, playableIds.indexOf(currentTrackId ?? playableIds[0]));
    const prevPos = currentPos > 0 ? currentPos - 1 : playableIds.length - 1;
    const prevId = playableIds[prevPos];
    if (prevId) {
      const rawIdx = queue.trackIds.indexOf(prevId);
      playTrackById(prevId, queue.id, rawIdx >= 0 ? rawIdx : 0);
    }
  }, [
    activeQueueId,
    currentTime,
    currentTrack,
    currentTrackId,
    playTrackById,
    queues,
    savePositionForTrack,
    visibleTracks,
  ]);

  useEffect(() => {
    audioEngine.setCallbacks(
      (time) => {
        setCurrentTime(time);
        const active = stateRef.current.tracks.find(
          (t) => t.id === stateRef.current.currentTrackId
        );
        if (active && stateRef.current.isPlaying) {
          savePositionForTrack(active, time, false);
        }
      },
      () => advanceQueue(true),
      (trackId, realDuration) => {
        const target = stateRef.current.tracks.find((t) => t.id === trackId);
        if (!target || target.duration === realDuration) return;
        const nextTracks = stateRef.current.tracks.map((t) => {
          if (t.id !== trackId) return t;
          const updated = { ...t, duration: realDuration };
          void updateStoredTrackMetadata(updated);
          return updated;
        });
        setTracks(nextTracks);
        if (target.duration === 0 && realDuration >= 600) {
          setPlaylists((prevPl) => autoBuildAudiobookPlaylists(nextTracks, prevPl));
        }
      }
    );
  }, [advanceQueue, savePositionForTrack]);

  useEffect(() => {
    if (sleepRemaining === null) return;
    const id = window.setInterval(() => {
      setSleepRemaining((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioEngine.pause();
          audioEngine.pauseBackground();
          const active = stateRef.current.tracks.find(
            (t) => t.id === stateRef.current.currentTrackId
          );
          if (active) {
            savePositionForTrack(active, audioEngine.getCurrentTime(), true);
          }
          setIsPlaying(false);
          setBgPlaying(false);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [sleepRemaining, savePositionForTrack]);

  // Persist clock & reminder settings + sync Android AlarmManager alarms
  useEffect(() => {
    persistClockSettings(clockSettings);
    if (isNativeAndroid()) {
      void syncAndroidClockAlarms(clockSettings);
    }
  }, [clockSettings]);

  const fireClockReminder = useCallback(
    (payload: {
      id: string;
      title: string;
      body: string;
      kind: 'hourly' | 'alarm';
      pauseAudio?: boolean;
      nowDate?: Date;
    }) => {
      const settings = clockSettingsRef.current;
      const d = payload.nowDate ?? new Date();
      const timeLabel = formatClockTime(d, settings.use24Hour);

      setActiveClockAlert({
        id: payload.id,
        title: payload.title,
        body: payload.body,
        timeLabel,
        kind: payload.kind,
        pauseAudio: Boolean(payload.pauseAudio),
      });

      if (payload.pauseAudio) {
        audioEngine.pause();
        audioEngine.pauseBackground();
        const active = stateRef.current.tracks.find(
          (t) => t.id === stateRef.current.currentTrackId
        );
        if (active) {
          savePositionForTrack(active, audioEngine.getCurrentTime(), true);
        }
        setIsPlaying(false);
        setBgPlaying(false);
      }

      void dispatchClockReminderNotification({
        id: payload.id,
        title: payload.title,
        body: payload.body,
        systemNotify: settings.systemNotificationEnabled,
        playSound: settings.soundChimeEnabled,
        kind: payload.kind,
        alarmTone: settings.alarmTone,
      });
    },
    [savePositionForTrack]
  );

  // Live 1-second Clock & Scheduled Hour Alarm watcher (works on PC + Android)
  useEffect(() => {
    const tickClock = () => {
      const current = new Date();
      setNow(current);

      const settings = clockSettingsRef.current;
      const yr = current.getFullYear();
      const mo = current.getMonth() + 1;
      const dy = current.getDate();
      const hr = current.getHours();
      const mn = current.getMinutes();
      const sec = current.getSeconds();
      const slotStamp = `${yr}-${mo}-${dy}-${hr}-${mn}`;

      const snoozed = snoozedAlertRef.current;
      if (snoozed && current.getTime() >= snoozed.triggerAtMs) {
        snoozedAlertRef.current = null;
        fireClockReminder({
          id: snoozed.id,
          title: snoozed.title,
          body: snoozed.body,
          kind: 'alarm',
          pauseAudio: snoozed.pauseAudio,
          nowDate: current,
        });
      }

      if (sec <= 3) {
        if (settings.hourlyChimeEnabled && mn === 0) {
          const key = `hourly::${slotStamp}`;
          if (!firedSlotsRef.current.has(key)) {
            firedSlotsRef.current.add(key);
            const hourText = formatClockTime(current, settings.use24Hour);
            fireClockReminder({
              id: `hourly-${hr}`,
              title: `It is ${hourText}`,
              body: "Hourly clock chime from Bill's Cave.",
              kind: 'hourly',
              nowDate: current,
            });
          }
        }

        const oneTimeTriggeredIds: string[] = [];
        for (const rem of settings.reminders) {
          if (!rem.enabled) continue;
          if (rem.hour === hr && rem.minute === mn) {
            const key = `${rem.id}::${slotStamp}`;
            if (!firedSlotsRef.current.has(key)) {
              firedSlotsRef.current.add(key);
              const hourText = formatClockTime(current, settings.use24Hour);
              fireClockReminder({
                id: rem.id,
                title: `Alarm — ${hourText}`,
                body: rem.label || 'Scheduled hour alarm',
                kind: 'alarm',
                pauseAudio: rem.pauseAudioOnTrigger,
                nowDate: current,
              });
              if (!rem.repeatDaily) {
                oneTimeTriggeredIds.push(rem.id);
              }
            }
          }
        }

        if (oneTimeTriggeredIds.length > 0) {
          setClockSettings((prev) => ({
            ...prev,
            reminders: prev.reminders.map((r) =>
              oneTimeTriggeredIds.includes(r.id) ? { ...r, enabled: false } : r
            ),
          }));
        }

        if (firedSlotsRef.current.size > 120) {
          firedSlotsRef.current.clear();
        }
      }
    };

    const id = window.setInterval(tickClock, 1000);
    return () => clearInterval(id);
  }, [fireClockReminder]);

  const handleRequestClockPermission = useCallback(async () => {
    const status = await requestCrossPlatformNotificationPermission();
    setNotificationPermission(status);
  }, []);

  const handleUpdateClockSettings = useCallback((patch: Partial<ClockSettings>) => {
    setClockSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleAddClockReminder = useCallback(
    (reminder: Omit<ClockReminderItem, 'id'>) => {
      const id = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setClockSettings((prev) => ({
        ...prev,
        reminders: [...prev.reminders, { ...reminder, id }].sort(
          (a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute)
        ),
      }));
      if (notificationPermission === 'default') {
        void handleRequestClockPermission();
      }
    },
    [handleRequestClockPermission, notificationPermission]
  );

  const handleToggleClockReminder = useCallback((reminderId: string) => {
    setClockSettings((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === reminderId ? { ...r, enabled: !r.enabled } : r
      ),
    }));
  }, []);

  const handleDeleteClockReminder = useCallback((reminderId: string) => {
    setClockSettings((prev) => ({
      ...prev,
      reminders: prev.reminders.filter((r) => r.id !== reminderId),
    }));
  }, []);

  const hasActiveClockReminder =
    clockSettings.hourlyChimeEnabled || clockSettings.reminders.some((r) => r.enabled);

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (isPlaying) {
      audioEngine.pause();
      const exact = audioEngine.getCurrentTime();
      setCurrentTime(exact);
      savePositionForTrack(currentTrack, exact, true);
      setIsPlaying(false);
    } else {
      if (isNativeAndroid()) {
        void ensureAndroidMediaPermission();
      }
      setIsPlaying(true);
      void audioEngine.resume();
    }
  }, [currentTrack, isPlaying, savePositionForTrack]);

  const handleStop = useCallback(() => {
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentTime(0);
    if (currentTrack) {
      savePositionForTrack(currentTrack, 0, true);
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
    void stopAndroidMediaNotification();
  }, [currentTrack, savePositionForTrack]);

  // Sync Android Media Notification & Windows Media Transport Controls (SMTC)
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    let cancelled = false;

    const updateMetadata = async () => {
      if (!currentTrack) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = 'none';
        return;
      }

      let resolvedArt = currentTrack.artwork;
      if (resolvedArt.startsWith('blob:')) {
        try {
          const blob = await fetch(resolvedArt).then((r) => r.blob());
          resolvedArt = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () =>
              resolve(typeof reader.result === 'string' ? reader.result : currentTrack.artwork);
            reader.onerror = () => resolve(currentTrack.artwork);
            reader.readAsDataURL(blob);
          });
        } catch {
          resolvedArt = `${window.location.origin}/pwa-512x512.png`;
        }
      } else if (!resolvedArt.startsWith('http') && !resolvedArt.startsWith('data:')) {
        resolvedArt = `${window.location.origin}${resolvedArt.startsWith('/') ? '' : '/'}${resolvedArt}`;
      }

      if (cancelled) return;

      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: [
          { src: resolvedArt, sizes: '512x512', type: 'image/jpeg' },
          { src: `${window.location.origin}/pwa-512x512.png`, sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    };

    void updateMetadata();
    return () => {
      cancelled = true;
    };
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // ignore unsupported media session actions on older browsers
      }
    };

    safeSetHandler('play', () => {
      if (!isPlaying && currentTrack) handleTogglePlay();
    });
    safeSetHandler('pause', () => {
      if (isPlaying) handleTogglePlay();
    });
    safeSetHandler('stop', () => {
      handleStop();
    });
    safeSetHandler('previoustrack', () => {
      handlePrev();
    });
    safeSetHandler('nexttrack', () => {
      handleNext();
    });
    safeSetHandler('seekbackward', (details) => {
      const offset = details.seekOffset ?? 10;
      const nextPos = Math.max(0, currentTime - offset);
      audioEngine.seek(nextPos);
      setCurrentTime(nextPos);
      savePositionForTrack(currentTrack, nextPos, true);
    });
    safeSetHandler('seekforward', (details) => {
      const offset = details.seekOffset ?? 10;
      const maxDur = currentTrack?.duration ?? currentTime + offset;
      const nextPos = Math.min(maxDur, currentTime + offset);
      audioEngine.seek(nextPos);
      setCurrentTime(nextPos);
      savePositionForTrack(currentTrack, nextPos, true);
    });
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        audioEngine.seek(details.seekTime);
        setCurrentTime(details.seekTime);
        savePositionForTrack(currentTrack, details.seekTime, true);
      }
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('stop', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
    };
  }, [
    currentTime,
    currentTrack,
    handleNext,
    handlePrev,
    handleStop,
    handleTogglePlay,
    isPlaying,
    savePositionForTrack,
  ]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    try {
      if (typeof navigator.mediaSession.setPositionState === 'function') {
        navigator.mediaSession.setPositionState({
          duration: Math.max(1, currentTrack.duration),
          playbackRate,
          position: Math.min(currentTime, Math.max(1, currentTrack.duration)),
        });
      }
    } catch {
      // ignore invalid position state during track switch
    }
  }, [currentTime, currentTrack, playbackRate]);

  // Native Android Foreground Media Notification Sync & Action Listeners
  useEffect(() => {
    if (!isNativeAndroid()) return;
    if (!currentTrack) {
      void stopAndroidMediaNotification();
      return;
    }
    lastAndroidSyncRef.current = Date.now();
    void syncAndroidMediaNotification({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artworkUrl: currentTrack.artwork,
      durationSec: currentTrack.duration,
      positionSec: audioEngine.getCurrentTime(),
      isPlaying,
    });
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!isNativeAndroid() || !currentTrack || !isPlaying) return;
    const now = Date.now();
    if (now - lastAndroidSyncRef.current < 1000) return;
    lastAndroidSyncRef.current = now;
    void syncAndroidMediaNotification({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artworkUrl: currentTrack.artwork,
      durationSec: currentTrack.duration,
      positionSec: currentTime,
      isPlaying: true,
    });
  }, [currentTime, currentTrack, isPlaying]);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    return subscribeAndroidMediaActions((evt) => {
      switch (evt.action) {
        case 'play':
          if (!stateRef.current.isPlaying && currentTrack) {
            handleTogglePlay();
          }
          break;
        case 'pause':
          if (stateRef.current.isPlaying) {
            handleTogglePlay();
          }
          break;
        case 'stop':
          handleStop();
          break;
        case 'next':
          handleNext();
          break;
        case 'prev':
          handlePrev();
          break;
        case 'rewind': {
          const nextPos = Math.max(0, audioEngine.getCurrentTime() - 15);
          audioEngine.seek(nextPos);
          setCurrentTime(nextPos);
          savePositionForTrack(currentTrack, nextPos, true);
          break;
        }
        case 'forward': {
          const cur = audioEngine.getCurrentTime();
          const maxDur = currentTrack?.duration ?? cur + 15;
          const nextPos = Math.min(maxDur, cur + 15);
          audioEngine.seek(nextPos);
          setCurrentTime(nextPos);
          savePositionForTrack(currentTrack, nextPos, true);
          break;
        }
        case 'seek': {
          if (typeof evt.seekSeconds === 'number' && Number.isFinite(evt.seekSeconds)) {
            const maxDur = currentTrack?.duration ?? evt.seekSeconds;
            const nextPos = Math.max(0, Math.min(maxDur, evt.seekSeconds));
            audioEngine.seek(nextPos);
            setCurrentTime(nextPos);
            savePositionForTrack(currentTrack, nextPos, true);
          }
          break;
        }
      }
    });
  }, [currentTrack, handleNext, handlePrev, handleStop, handleTogglePlay, savePositionForTrack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowRight') {
        const nextPos = Math.min(currentTrack?.duration ?? currentTime + 5, currentTime + 5);
        audioEngine.seek(nextPos);
        setCurrentTime(nextPos);
        savePositionForTrack(currentTrack, nextPos, true);
      } else if (e.code === 'ArrowLeft') {
        const nextPos = Math.max(0, currentTime - 5);
        audioEngine.seek(nextPos);
        setCurrentTime(nextPos);
        savePositionForTrack(currentTrack, nextPos, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, currentTrack, handleTogglePlay, savePositionForTrack]);

  const handleImportAudioFiles = async (
    files: FileList | File[],
    importAsCloaked = false,
    playAsBackground = false,
    targetPlaylistId?: string
  ) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    const hasBookPackage = fileArr.some(
      (f) =>
        /\.(epub|daisy|zip|opf|smil|ncx)$/i.test(f.name) ||
        /(?:^|\/)ncc\.html?$/i.test(f.name) ||
        f.type === 'application/epub+zip' ||
        f.type === 'application/zip'
    );
    if (hasBookPackage) {
      setImportNotice({ type: 'info', text: 'Unpacking audiobook archive...' });
    }

    // Check if an accompanying cover image file was dropped alongside audiobooks
    const companionImage = fileArr.find((f) => f.type.startsWith('image/'));
    const companionArtUrl = companionImage ? URL.createObjectURL(companionImage) : undefined;

    const pkgResult = await parseAudiobookPackages(fileArr);
    const audioFiles = fileArr.filter(
      (f) => !pkgResult.consumedFileNames.has(f.name) && isSupportedDirectAudioFile(f)
    );

    if (pkgResult.items.length === 0 && audioFiles.length === 0) {
      if (pkgResult.errorMessage) {
        setImportNotice({ type: 'error', text: pkgResult.errorMessage });
        window.setTimeout(() => setImportNotice(null), 6000);
      } else {
        setImportNotice(null);
      }
      return;
    }

    const probeFileDurationAndMeta = async (file: File) => {
      const objectUrl = URL.createObjectURL(file);
      const probeDuration = new Promise<number>((resolve) => {
        const probe = new Audio();
        probe.preload = 'metadata';
        let done = false;
        const finish = (secs: number) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          probe.removeAttribute('src');
          probe.load();
          resolve(secs);
        };
        const timer = window.setTimeout(() => finish(0), 2500);
        probe.addEventListener('loadedmetadata', () => {
          finish(
            Number.isFinite(probe.duration) && probe.duration > 0
              ? Math.round(probe.duration)
              : 0
          );
        });
        probe.addEventListener('error', () => finish(0));
        probe.src = objectUrl;
      });

      const metaPromise = Promise.race([
        extractAudioMetadata(file).catch(() => ({}) as ExtractedAudioMeta),
        new Promise<ExtractedAudioMeta>((resolve) =>
          window.setTimeout(() => resolve({}), 3500)
        ),
      ]);

      const [probedDur, meta] = await Promise.all([probeDuration, metaPromise]);
      return {
        objectUrl,
        duration: probedDur > 0 ? probedDur : (meta.durationSec ?? 0),
        meta,
      };
    };

    const importedPairs: Array<{ track: Track; file: File | null }> = [];

    // 1. Add unpacked EPUB / DAISY / ZIP audiobook items
    for (const pkg of pkgResult.items) {
      if (pkg.file) {
        const { objectUrl, duration, meta } = await probeFileDurationAndMeta(pkg.file);
        const resolvedArt = pkg.artworkUrl || meta.artworkUrl || companionArtUrl || COVER_MIDNIGHT_ECHOES;
        const resolvedChapters =
          pkg.chapters && pkg.chapters.length > 0 ? pkg.chapters : meta.chapters;

        importedPairs.push({
          track: {
            id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: pkg.title || meta.title || pkg.file.name.replace(/\.[^/.]+$/, ''),
            artist: pkg.artist || meta.artist || 'Audiobook',
            album: pkg.album || meta.album || "Bill's Library",
            duration: duration || pkg.durationHint || 0,
            artwork: resolvedArt,
            hasOriginalArt: Boolean(pkg.artworkUrl || meta.artworkUrl || companionArtUrl),
            format: pkg.format,
            playbackMode: 'audio',
            sourceType: 'local',
            audioUrl: objectUrl,
            fingerprint: pkg.fingerprintHint || buildTrackFingerprint(pkg.file),
            chapters: resolvedChapters,
            bookSections: pkg.bookSections,
            isFavorite: false,
            isCloaked: importAsCloaked,
            addedAt: Date.now(),
          },
          file: pkg.file,
        });
      } else {
        // Text-only EPUB / DAISY (chapters + readable book sections + Read-Aloud narration)
        const resolvedArt = pkg.artworkUrl || companionArtUrl || COVER_MIDNIGHT_ECHOES;
        importedPairs.push({
          track: {
            id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: pkg.title,
            artist: pkg.artist,
            album: pkg.album,
            duration: pkg.durationHint ?? 60,
            artwork: resolvedArt,
            hasOriginalArt: Boolean(pkg.artworkUrl || companionArtUrl),
            format: pkg.format,
            playbackMode: 'speech',
            sourceType: 'local',
            fingerprint: pkg.fingerprintHint,
            chapters: pkg.chapters,
            bookSections: pkg.bookSections,
            isFavorite: false,
            isCloaked: importAsCloaked,
            addedAt: Date.now(),
          },
          file: null,
        });
      }
    }

    // 2. Add direct audio & audiobook files (MP3, M4B, AAC, FLAC, OGG, OPUS, WAV, etc.)
    for (const file of audioFiles) {
      const { objectUrl, duration, meta } = await probeFileDurationAndMeta(file);
      const fingerprint = buildTrackFingerprint(file);

      const fallbackTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      const ext = file.name.split('.').pop()?.toUpperCase() || 'AUDIO';
      const resolvedArt = meta.artworkUrl || companionArtUrl || COVER_MIDNIGHT_ECHOES;

      const newTrack: Track = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: meta.title || fallbackTitle,
        artist: meta.artist || (ext === 'M4B' ? 'Audiobook' : 'Local Audio'),
        album: meta.album || (ext === 'M4B' ? fallbackTitle : "Bill's Library"),
        duration,
        artwork: resolvedArt,
        hasOriginalArt: Boolean(meta.artworkUrl || companionArtUrl),
        format: ext,
        playbackMode: 'audio',
        sourceType: 'local',
        audioUrl: objectUrl,
        fingerprint,
        chapters: meta.chapters,
        isFavorite: false,
        isCloaked: importAsCloaked,
        addedAt: Date.now(),
      };

      importedPairs.push({ track: newTrack, file });
    }

    if (pkgResult.errorMessage) {
      setImportNotice({ type: 'error', text: pkgResult.errorMessage });
      window.setTimeout(() => setImportNotice(null), 6000);
    } else {
      setImportNotice(null);
    }

    if (importedPairs.length === 0) return;

    // Share extracted cover artwork across parts of the same audiobook series
    const seriesArtMap = new Map<string, string>();
    for (const existing of stateRef.current.tracks) {
      if (existing.hasOriginalArt) {
        const key = extractAudiobookSeries(existing.title, existing.album).seriesKey;
        if (key && !seriesArtMap.has(key)) {
          seriesArtMap.set(key, existing.artwork);
        }
      }
    }
    for (const { track } of importedPairs) {
      if (track.hasOriginalArt) {
        const key = extractAudiobookSeries(track.title, track.album).seriesKey;
        if (key && !seriesArtMap.has(key)) {
          seriesArtMap.set(key, track.artwork);
        }
      }
    }
    for (const pair of importedPairs) {
      if (!pair.track.hasOriginalArt) {
        const key = extractAudiobookSeries(pair.track.title, pair.track.album).seriesKey;
        const sharedArt = key ? seriesArtMap.get(key) : undefined;
        if (sharedArt) {
          pair.track = { ...pair.track, artwork: sharedArt, hasOriginalArt: true };
        }
      }
    }

    // Sort newly imported parts numerically (1, 2, ..., 10) so Chapter/Part 1 plays first
    importedPairs.sort((a, b) => compareTracksNumerically(a.track, b.track));

    for (const { track, file } of importedPairs) {
      void saveTrackToStorage(track, file);
    }

    const importedTracks = importedPairs.map((p) => p.track);
    const nextAllTracks = [...importedTracks, ...stateRef.current.tracks];
    setTracks((prev) => [...importedTracks, ...prev]);

    if (playAsBackground) {
      if (importedTracks[0]) {
        const bg = importedTracks[0];
        setBgTrackId(bg.id);
        setBgPlaying(true);
        void audioEngine.playBackgroundTrack(bg);
      }
      return;
    }

    if (!importAsCloaked) {
      setSearchQuery('');
      const currentQueues = stateRef.current.queues.length > 0 ? stateRef.current.queues : INITIAL_QUEUES;
      const targetId = currentQueues.some((q) => q.id === stateRef.current.activeQueueId)
        ? stateRef.current.activeQueueId
        : currentQueues[0].id;
      setActiveQueueId(targetId);
      setQueues((prev) => {
        const baseQueues = prev.length > 0 ? prev : INITIAL_QUEUES;
        return baseQueues.map((q) =>
          q.id === targetId
            ? {
                ...q,
                trackIds: [...importedTracks.map((t) => t.id), ...q.trackIds],
                currentIndex: 0,
              }
            : q
        );
      });
      setPlaylists((prevPl) => {
        const importedIds = importedTracks.map((t) => t.id);
        let updated = prevPl;
        if (targetPlaylistId) {
          updated = prevPl.map((pl) =>
            pl.id === targetPlaylistId
              ? {
                  ...pl,
                  trackIds: [...pl.trackIds, ...importedIds.filter((id) => !pl.trackIds.includes(id))],
                }
              : pl
          );
        }
        return autoBuildAudiobookPlaylists(nextAllTracks, updated);
      });
      if (!targetPlaylistId) {
        setActiveTab('queue');
      }
      if (importedTracks[0]) {
        if (currentTrack) {
          savePositionForTrack(currentTrack, audioEngine.getCurrentTime(), true);
        }
        const firstTrack = importedTracks[0];
        const resumeAt = getSavedTrackPosition(positionsRef.current, firstTrack);
        setCurrentTrackId(firstTrack.id);
        setCurrentTime(resumeAt);
        setIsPlaying(true);
        setZenMode(true);
        void audioEngine.playTrack(firstTrack, resumeAt);
      }
    }
  };

  const handleResetTrackPosition = useCallback(
    (trackId: string) => {
      const target = tracks.find((t) => t.id === trackId) ?? null;
      if (!target) return;
      savePositionForTrack(target, 0, true);
      if (currentTrackId === trackId) {
        audioEngine.seek(0);
        setCurrentTime(0);
      }
    },
    [currentTrackId, savePositionForTrack, tracks]
  );

  const handleToggleCloak = (trackId: string) => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target) return;
    const updatedTrack = { ...target, isCloaked: !target.isCloaked };
    setTracks((prev) => prev.map((t) => (t.id === trackId ? updatedTrack : t)));
    void updateStoredTrackMetadata(updatedTrack);

    // If we just cloaked the currently playing track while vault is locked, pause or switch safely
    if (currentTrackId === trackId && !target.isCloaked && !cloakUnlocked) {
      savePositionForTrack(target, audioEngine.getCurrentTime(), true);
      audioEngine.pause();
      setIsPlaying(false);
      const fallback = visibleTracks.find((t) => t.id !== trackId) ?? null;
      setCurrentTrackId(fallback?.id ?? null);
      if (fallback) {
        const resumeAt = getSavedTrackPosition(positionsRef.current, fallback);
        setCurrentTime(resumeAt);
        void audioEngine.loadTrack(fallback, resumeAt, false);
      } else {
        setCurrentTime(0);
      }
    }
  };

  const handleLockCloak = () => {
    setCloakUnlocked(false);
    if (currentTrack?.isCloaked) {
      savePositionForTrack(currentTrack, audioEngine.getCurrentTime(), true);
      audioEngine.pause();
      setIsPlaying(false);
      const fallback = visibleTracks[0] ?? null;
      setCurrentTrackId(fallback?.id ?? null);
      if (fallback) {
        const resumeAt = getSavedTrackPosition(positionsRef.current, fallback);
        setCurrentTime(resumeAt);
        void audioEngine.loadTrack(fallback, resumeAt, false);
      } else {
        setCurrentTime(0);
      }
    }
  };

  const handleReplaceTrackArtwork = (trackId: string, file: File) => {
    const newUrl = URL.createObjectURL(file);
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        const updated = { ...t, artwork: newUrl, hasOriginalArt: true };
        void updateStoredTrackMetadata(updated);
        return updated;
      })
    );
  };

  const handleUploadWallpaper = (file: File) => {
    const url = URL.createObjectURL(file);
    const id = `custom-wp-${Date.now()}`;
    const name = file.name.replace(/\.[^/.]+$/, '').slice(0, 22) || 'Custom Wallpaper';
    const preset: WallpaperPreset = {
      id,
      name,
      subtitle: 'Custom upload',
      url,
      isCustom: true,
    };
    setWallpapers((prev) => [...prev, preset]);
    setAppearance((prev) => ({ ...prev, selectedId: id }));
    void saveWallpaperToStorage(preset, file);
  };

  const handleDeleteWallpaper = (wallpaperId: string) => {
    const target = wallpapers.find((w) => w.id === wallpaperId);
    if (!target?.isCustom) return;
    if (target.url.startsWith('blob:')) {
      URL.revokeObjectURL(target.url);
    }
    setWallpapers((prev) => prev.filter((w) => w.id !== wallpaperId));
    setAppearance((prev) =>
      prev.selectedId === wallpaperId ? { ...prev, selectedId: INITIAL_WALLPAPERS[0].id } : prev
    );
    void deleteWallpaperFromStorage(wallpaperId);
  };

  const handleDeleteTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const deleteSet = new Set(trackIds);
      const removedTracks = stateRef.current.tracks.filter((t) => deleteSet.has(t.id));
      if (removedTracks.length === 0) return;

      for (const t of removedTracks) {
        if (t.audioUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(t.audioUrl);
        }
      }

      const remainingTracks = stateRef.current.tracks.filter((t) => !deleteSet.has(t.id));
      setTracks(remainingTracks);

      // Remove from queues and keep queue indices valid
      setQueues((prev) =>
        prev.map((q) => {
          const nextIds = q.trackIds.filter((id) => !deleteSet.has(id));
          const nextIdx = Math.max(0, Math.min(q.currentIndex, nextIds.length - 1));
          return { ...q, trackIds: nextIds, currentIndex: nextIdx };
        })
      );

      // Remove from playlists (drop empty auto-audiobook series playlists automatically)
      setPlaylists((prev) =>
        prev
          .map((pl) => ({
            ...pl,
            trackIds: pl.trackIds.filter((id) => !deleteSet.has(id)),
          }))
          .filter((pl) => !(pl.isAutoAudiobook && pl.trackIds.length === 0))
      );

      // Clean saved resume positions & listening stats
      const nextPositions = { ...positionsRef.current };
      const nextStats = { ...statsRef.current };
      for (const t of removedTracks) {
        delete nextPositions[t.id];
        delete nextStats[t.id];
        if (t.fingerprint) {
          delete nextPositions[t.fingerprint];
          delete nextStats[t.fingerprint];
        }
        const loose = getLooseFingerprintFromFingerprint(t.fingerprint);
        if (loose) {
          delete nextPositions[loose];
          delete nextStats[loose];
        }
      }
      positionsRef.current = nextPositions;
      setSavedPositions(nextPositions);
      persistPositions(nextPositions);
      statsRef.current = nextStats;
      setListeningStats(nextStats);
      persistListeningStats(nextStats);

      // Clear background layer if deleted
      if (bgTrackId && deleteSet.has(bgTrackId)) {
        audioEngine.stopBackground();
        setBgPlaying(false);
        setBgTrackId(null);
      }

      // Close artwork inspection if inspecting deleted track
      if (inspectingTrackId && deleteSet.has(inspectingTrackId)) {
        setInspectingTrackId(null);
      }

      // Stop / switch main player if the active track was deleted
      if (stateRef.current.currentTrackId && deleteSet.has(stateRef.current.currentTrackId)) {
        audioEngine.stop();
        setIsPlaying(false);
        const nextVisible = remainingTracks.find((t) => !t.isCloaked) ?? null;
        setCurrentTrackId(nextVisible?.id ?? null);
        if (nextVisible) {
          const resumeAt = getSavedTrackPosition(nextPositions, nextVisible);
          setCurrentTime(resumeAt);
          void audioEngine.loadTrack(nextVisible, resumeAt, false);
        } else {
          setCurrentTime(0);
        }
      }

      void deleteTracksFromStorage(trackIds);
    },
    [bgTrackId, inspectingTrackId]
  );

  const handleResetTrackStat = useCallback((trackId: string) => {
    const target = stateRef.current.tracks.find((t) => t.id === trackId);
    const nextStats = { ...statsRef.current };
    delete nextStats[trackId];
    if (target?.fingerprint) {
      delete nextStats[target.fingerprint];
    }
    const loose = getLooseFingerprintFromFingerprint(target?.fingerprint);
    if (loose) {
      delete nextStats[loose];
    }
    if (activeListenAnchorRef.current?.trackId === trackId) {
      activeListenAnchorRef.current.startedAtMs = Date.now();
    }
    statsRef.current = nextStats;
    setListeningStats(nextStats);
    persistListeningStats(nextStats);
  }, []);

  const handleResetAllStats = useCallback(() => {
    if (activeListenAnchorRef.current) {
      activeListenAnchorRef.current.startedAtMs = Date.now();
    }
    statsRef.current = {};
    setListeningStats({});
    persistListeningStats({});
  }, []);

  const handleClearUploadedMediaKeepSettings = useCallback(() => {
    audioEngine.stop();
    audioEngine.stopBackground();
    void stopAndroidMediaNotification();

    for (const t of stateRef.current.tracks) {
      if (t.audioUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(t.audioUrl);
      }
    }
    for (const wp of wallpapers) {
      if (wp.isCustom && wp.url.startsWith('blob:')) {
        URL.revokeObjectURL(wp.url);
      }
    }

    const presetIds = INITIAL_WALLPAPERS.map((w) => w.id);
    activeListenAnchorRef.current = null;
    setTracks([]);
    setPlaylists([]);
    setQueues(INITIAL_QUEUES.map((q) => ({ ...q, trackIds: [], currentIndex: 0 })));
    setActiveQueueId(INITIAL_QUEUES[0].id);
    setCurrentTrackId(null);
    setCurrentTime(0);
    setIsPlaying(false);
    setBgTrackId(null);
    setBgPlaying(false);
    setInspectingTrackId(null);
    setSearchQuery('');
    positionsRef.current = {};
    setSavedPositions({});
    statsRef.current = {};
    setListeningStats({});
    setWallpapers(INITIAL_WALLPAPERS);
    setAppearance((prev) => ({
      ...prev,
      selectedId: presetIds.includes(prev.selectedId) ? prev.selectedId : INITIAL_WALLPAPERS[0].id,
    }));

    void clearUploadedMediaKeepSettings(presetIds, INITIAL_QUEUES);
  }, [wallpapers]);

  const handlePlayTrackFromQueue = (idx: number) => {
    const queue = queues.find((q) => q.id === activeQueueId);
    if (!queue) return;
    const trackId = queue.trackIds[idx];
    if (trackId) {
      playTrackById(trackId, queue.id, idx);
    }
  };

  const handlePlayTrackDirect = (trackId: string) => {
    const queue = queues.find((q) => q.id === activeQueueId);
    setZenMode(true);
    if (!queue) {
      playTrackById(trackId);
      return;
    }
    const existingIdx = queue.trackIds.indexOf(trackId);
    if (existingIdx !== -1) {
      playTrackById(trackId, queue.id, existingIdx);
    } else {
      const nextTrackIds = [...queue.trackIds, trackId];
      const newIdx = nextTrackIds.length - 1;
      setQueues((prev) =>
        prev.map((q) =>
          q.id === activeQueueId ? { ...q, trackIds: nextTrackIds, currentIndex: newIdx } : q
        )
      );
      playTrackById(trackId);
    }
  };

  const handlePlayTrackList = (trackIds: string[]) => {
    if (trackIds.length === 0) return;
    setQueues((prev) =>
      prev.map((q) =>
        q.id === activeQueueId ? { ...q, trackIds: [...trackIds], currentIndex: 0 } : q
      )
    );
    setZenMode(true);
    playTrackById(trackIds[0], activeQueueId, 0);
  };

  const handleAddToQueue = (trackId: string) => {
    setQueues((prev) =>
      prev.map((q) =>
        q.id === activeQueueId ? { ...q, trackIds: [...q.trackIds, trackId] } : q
      )
    );
  };

  const handleRemoveFromQueue = (idx: number) => {
    setQueues((prev) =>
      prev.map((q) => {
        if (q.id !== activeQueueId) return q;
        const nextIds = q.trackIds.filter((_, i) => i !== idx);
        const nextIndex = Math.max(0, Math.min(q.currentIndex, nextIds.length - 1));
        return { ...q, trackIds: nextIds, currentIndex: nextIndex };
      })
    );
  };

  const handleMoveQueueItem = (idx: number, dir: -1 | 1) => {
    setQueues((prev) =>
      prev.map((q) => {
        if (q.id !== activeQueueId) return q;
        const targetIdx = idx + dir;
        if (targetIdx < 0 || targetIdx >= q.trackIds.length) return q;
        const nextIds = [...q.trackIds];
        [nextIds[idx], nextIds[targetIdx]] = [nextIds[targetIdx], nextIds[idx]];
        let nextCurrent = q.currentIndex;
        if (q.currentIndex === idx) nextCurrent = targetIdx;
        else if (q.currentIndex === targetIdx) nextCurrent = idx;
        return { ...q, trackIds: nextIds, currentIndex: nextCurrent };
      })
    );
  };

  const handleShuffleQueue = () => {
    setQueues((prev) =>
      prev.map((q) => {
        if (q.id !== activeQueueId || q.trackIds.length < 2) return q;
        const shuffled = [...q.trackIds];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return { ...q, trackIds: shuffled, currentIndex: 0 };
      })
    );
  };

  const handleClearQueue = () => {
    setQueues((prev) =>
      prev.map((q) => (q.id === activeQueueId ? { ...q, trackIds: [], currentIndex: 0 } : q))
    );
  };

  const handleToggleFavorite = (trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        const updated = { ...t, isFavorite: !t.isFavorite };
        void updateStoredTrackMetadata(updated);
        return updated;
      })
    );
  };

  const handleCreatePlaylist = (name: string, initialTrackIds: string[] = []): string => {
    const id = `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newPl: Playlist = {
      id,
      name,
      description: 'Custom Bill’s Cave playlist',
      trackIds: [...initialTrackIds],
    };
    setPlaylists((prev) => [newPl, ...prev]);
    return id;
  };

  const handleAddToPlaylist = (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId && !pl.trackIds.includes(trackId)
          ? { ...pl, trackIds: [...pl.trackIds, trackId] }
          : pl
      )
    );
  };

  const handleAddManyToPlaylist = (playlistId: string, trackIds: string[]) => {
    if (trackIds.length === 0) return;
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const missing = trackIds.filter((id) => !pl.trackIds.includes(id));
        return missing.length > 0 ? { ...pl, trackIds: [...pl.trackIds, ...missing] } : pl;
      })
    );
  };

  const handleRemoveFromPlaylist = (playlistId: string, trackId: string) => {
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === playlistId
          ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) }
          : pl
      )
    );
  };

  const handleDeletePlaylist = (playlistId: string) => {
    setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
  };

  const handleSortPlaylistNumerically = (playlistId: string) => {
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const sortedIds = [...pl.trackIds].sort((idA, idB) => {
          const ta = trackMap.get(idA);
          const tb = trackMap.get(idB);
          if (!ta || !tb) return 0;
          return compareTracksNumerically(ta, tb);
        });
        return { ...pl, trackIds: sortedIds };
      })
    );
  };

  const hudBg = `rgba(10, 12, 17, ${appearance.panelOpacity / 100})`;

  return (
    <div
      className="h-screen w-screen bg-[#08090c] flex items-center justify-center overflow-hidden select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingAudio(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingAudio(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingAudio(false);
        if (e.dataTransfer.files?.length) {
          void handleImportAudioFiles(e.dataTransfer.files, false);
        }
      }}
    >
      {/* 16:9 Full HD (1920x1080) PC Stage / Full-Screen Mobile Stage */}
      <div className="relative w-full h-full md:w-[min(100vw,calc(100vh*16/9),1920px)] md:h-[min(100vh,calc(100vw*9/16),1080px)] flex flex-col justify-between overflow-hidden bg-[#08090c] md:shadow-2xl">
      {/* Hidden Audio File Inputs (public + direct-to-cloak + EPUB/DAISY) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,audio/mp4,application/epub+zip,.mp3,.m4a,.m4b,.mp4,.flac,.ogg,.oga,.opus,.wav,.aac,.wma,.aiff,.aif,.caf,.webm,.3gp,.epub,.daisy,.zip,.opf,.ncx,.smil,.html"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length) {
            void handleImportAudioFiles(picked, false);
          }
        }}
      />
      <input
        ref={cloakFileInputRef}
        type="file"
        accept="audio/*,audio/mp4,application/epub+zip,.mp3,.m4a,.m4b,.mp4,.flac,.ogg,.oga,.opus,.wav,.aac,.wma,.aiff,.aif,.caf,.webm,.3gp,.epub,.daisy,.zip,.opf,.ncx,.smil,.html"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length) {
            void handleImportAudioFiles(picked, true, false);
          }
        }}
      />
      <input
        ref={bgFileInputRef}
        type="file"
        accept="audio/*,audio/mp4,.mp3,.m4a,.m4b,.mp4,.flac,.ogg,.oga,.opus,.wav,.aac,.wma,.aiff,.aif,.caf,.webm,.3gp"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length) {
            void handleImportAudioFiles(picked, false, true);
          }
        }}
      />
      <input
        ref={playlistFileInputRef}
        type="file"
        accept="audio/*,audio/mp4,application/epub+zip,.mp3,.m4a,.m4b,.mp4,.flac,.ogg,.oga,.opus,.wav,.aac,.wma,.aiff,.aif,.caf,.webm,.3gp,.epub,.daisy,.zip,.opf,.ncx,.smil,.html"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          const targetId = targetPlaylistIdRef.current ?? undefined;
          targetPlaylistIdRef.current = null;
          e.target.value = '';
          if (picked.length) {
            void handleImportAudioFiles(picked, false, false, targetId);
          }
        }}
      />

      {/* FULL-BLEED BACKGROUND WALLPAPER (16:9 Stage) */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden bg-[#08090c]">
        <img
          src={activeWallpaper.url}
          alt={activeWallpaper.name}
          referrerPolicy="no-referrer"
          style={{
            filter: appearance.blur > 0 ? `blur(${appearance.blur}px)` : undefined,
            transform: appearance.blur > 0 ? 'scale(1.04)' : 'scale(1)',
          }}
          className="w-full h-full object-cover transition-transform duration-500"
        />
        <div
          style={{
            opacity: (zenMode ? Math.max(8, appearance.dimmer - 8) : appearance.dimmer) / 100,
          }}
          className="absolute inset-0 bg-[#07080c] transition-opacity duration-300"
        />
      </div>

      {/* SLIM TOP BAR: Brand Name + Live Clock + Settings Icon */}
      <TopFeatureBar
        isFeaturesOpen={!zenMode && activeTab === 'features'}
        hasActiveFeatureHighlight={
          sleepRemaining !== null ||
          eqSettings.caveReverb ||
          bgPlaying ||
          visualizerMode !== 'off' ||
          hasActiveClockReminder
        }
        onToggleFeaturesWindow={() => {
          if (!zenMode && activeTab === 'features') {
            setZenMode(true);
          } else {
            setActiveTab('features');
            setActiveFeatureSection('all');
            setZenMode(false);
          }
        }}
        onOpenClockSection={() => {
          setActiveTab('features');
          setActiveFeatureSection('clock');
          setZenMode(false);
        }}
        now={now}
        use24Hour={clockSettings.use24Hour}
        hasActiveClockReminder={hasActiveClockReminder}
        panelOpacity={appearance.panelOpacity}
      />

      {/* TOP LIBRARY & FEATURES WINDOW TABS (ABOVE) */}
      <MusicoletNavTabs
        activeTab={activeTab}
        isOpen={!zenMode}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'features') {
            setActiveFeatureSection('all');
          }
        }}
        onToggleOpen={() => setZenMode((prev) => !prev)}
        panelOpacity={appearance.panelOpacity}
      />

      {/* UNIFIED POPUP WINDOW FOR QUEUE / TRACKS / ALBUMS / ARTISTS / PLAYLISTS / FEATURES */}
      {!zenMode && (
        <div
          className="absolute inset-0 z-40 flex items-start justify-center pt-22 px-3 sm:px-5 bg-black/45 backdrop-blur-xs"
          onClick={() => setZenMode(true)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${activeTab} window`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg md:max-w-3xl xl:max-w-4xl rounded-2xl bg-[#0B0D12]/94 border border-white/[0.12] backdrop-blur-xl shadow-2xl overflow-hidden flex flex-col max-h-[72vh]"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.08]">
              <h2 className="font-display text-sm font-semibold text-zinc-100 capitalize">
                {activeTab}
              </h2>

              <div className="flex items-center gap-2">
                {activeTab !== 'features' && (
                  <div className="relative flex items-center w-36 sm:w-44 md:w-56">
                    <Search className="w-3 h-3 text-zinc-400 absolute left-2.5 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter..."
                      aria-label="Filter library"
                      className="w-full h-7 pl-7 pr-6 rounded-md bg-white/[0.06] border border-white/[0.1] text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60 transition-colors"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear filter"
                        className="absolute right-1.5 text-zinc-400 hover:text-zinc-200 p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setZenMode(true)}
                  aria-label={`Close ${activeTab} window`}
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col h-[360px] md:h-[480px]">
              {activeTab === 'features' ? (
                <FeaturesPanel
                  activeSection={activeFeatureSection}
                  onSelectSection={setActiveFeatureSection}
                  onTriggerAddAudio={() => fileInputRef.current?.click()}
                  eqSettings={eqSettings}
                  onUpdateEqBands={(bands, preset) => {
                    setEqSettings((prev) => ({ ...prev, bands, preset }));
                    audioEngine.setEqBands(bands);
                  }}
                  onToggleCaveReverb={() => {
                    setEqSettings((prev) => {
                      const next = !prev.caveReverb;
                      audioEngine.setCaveReverb(next);
                      return { ...prev, caveReverb: next };
                    });
                  }}
                  wallpapers={wallpapers}
                  appearance={appearance}
                  onUpdateAppearance={(patch) => setAppearance((prev) => ({ ...prev, ...patch }))}
                  onUploadWallpaper={handleUploadWallpaper}
                  onDeleteWallpaper={handleDeleteWallpaper}
                  sleepRemaining={sleepRemaining}
                  onSetSleepTimer={(mins) =>
                    setSleepRemaining(mins === null || mins <= 0 ? null : Math.round(mins * 60))
                  }
                  cloakedTracks={cloakedTracks}
                  cloakPin={cloakPin}
                  cloakUnlocked={cloakUnlocked}
                  onUnlockCloak={(attempt) => {
                    if (!cloakPin || attempt === cloakPin) {
                      setCloakUnlocked(true);
                      return true;
                    }
                    return false;
                  }}
                  onLockCloak={handleLockCloak}
                  onSetCloakPin={(newPin) => {
                    setCloakPin(newPin);
                    try {
                      if (newPin) localStorage.setItem('bills-cave-cloak-pin', newPin);
                      else localStorage.removeItem('bills-cave-cloak-pin');
                    } catch {
                      // ignore storage errors
                    }
                  }}
                  onPlayCloakedTrack={(id) => playTrackById(id)}
                  onToggleCloak={handleToggleCloak}
                  onDeleteTracks={handleDeleteTracks}
                  onImportCloakedAudio={() => cloakFileInputRef.current?.click()}
                  libraryTracks={visibleTracks}
                  bgTrack={bgTrack}
                  bgPlaying={bgPlaying}
                  bgVolume={bgVolume}
                  bgLoop={bgLoop}
                  onSelectBgTrack={(id) => {
                    const selected = tracks.find((t) => t.id === id);
                    if (!selected) return;
                    setBgTrackId(selected.id);
                    setBgPlaying(true);
                    void audioEngine.playBackgroundTrack(selected);
                  }}
                  onToggleBgPlay={() => {
                    if (!bgTrack) return;
                    if (bgPlaying) {
                      audioEngine.pauseBackground();
                      setBgPlaying(false);
                    } else {
                      setBgPlaying(true);
                      void audioEngine.playBackgroundTrack(bgTrack);
                    }
                  }}
                  onStopBgTrack={() => {
                    audioEngine.stopBackground();
                    setBgPlaying(false);
                    setBgTrackId(null);
                  }}
                  onBgVolumeChange={(val) => {
                    setBgVolume(val);
                    audioEngine.setBackgroundVolume(val);
                  }}
                  onToggleBgLoop={() => {
                    setBgLoop((prev) => {
                      const next = !prev;
                      audioEngine.setBackgroundLoop(next);
                      return next;
                    });
                  }}
                  onImportBgAudio={() => bgFileInputRef.current?.click()}
                  visualizerMode={visualizerMode}
                  visualizerSensitivity={visualizerSensitivity}
                  visualizerColor={visualizerColor}
                  visualizerDensity={visualizerDensity}
                  visualizerGlow={visualizerGlow}
                  syncAccentColor={syncAccentColor}
                  isPlaying={isPlaying}
                  onChangeVisualizerMode={setVisualizerMode}
                  onChangeVisualizerSensitivity={setVisualizerSensitivity}
                  onChangeVisualizerColor={setVisualizerColor}
                  onChangeVisualizerDensity={setVisualizerDensity}
                  onToggleVisualizerGlow={() => setVisualizerGlow((prev) => !prev)}
                  onToggleSyncAccentColor={() => setSyncAccentColor((prev) => !prev)}
                  uploadedTracksCount={tracks.length}
                  customWallpapersCount={wallpapers.filter((w) => Boolean(w.isCustom)).length}
                  onClearUploadedMedia={handleClearUploadedMediaKeepSettings}
                  now={now}
                  clockSettings={clockSettings}
                  notificationPermission={notificationPermission}
                  onUpdateClockSettings={handleUpdateClockSettings}
                  onAddClockReminder={handleAddClockReminder}
                  onToggleClockReminder={handleToggleClockReminder}
                  onDeleteClockReminder={handleDeleteClockReminder}
                  onRequestNotificationPermission={() => {
                    void handleRequestClockPermission();
                  }}
                  onTestClockReminder={() => {
                    fireClockReminder({
                      id: `test-${Date.now()}`,
                      title: `Alarm — ${formatClockTime(now, clockSettings.use24Hour)}`,
                      body: 'Test clock alarm (PC & Android)',
                      kind: 'alarm',
                      nowDate: now,
                    });
                  }}
                />
              ) : activeTab === 'stats' ? (
                <StatsWindow
                  tracks={visibleTracks}
                  playlists={playlists}
                  currentTrackId={currentTrackId}
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  savedPositions={savedPositions}
                  listeningStats={listeningStats}
                  searchQuery={searchQuery}
                  onPlayTrackDirect={handlePlayTrackDirect}
                  onPlayTrackList={handlePlayTrackList}
                  onInspectArtwork={(track) => setInspectingTrackId(track.id)}
                  onResetTrackStat={handleResetTrackStat}
                  onResetAllStats={handleResetAllStats}
                  onTriggerAddAudio={() => fileInputRef.current?.click()}
                />
              ) : (
                <LibraryViews
                  activeTab={activeTab}
                  tracks={visibleTracks}
                  queues={queues}
                  activeQueueId={activeQueueId}
                  currentTrackId={currentTrackId}
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  playlists={playlists}
                  searchQuery={searchQuery}
                  savedPositions={savedPositions}
                  onSelectQueue={setActiveQueueId}
                  onPlayTrackFromQueue={handlePlayTrackFromQueue}
                  onPlayTrackDirect={handlePlayTrackDirect}
                  onResetTrackPosition={handleResetTrackPosition}
                  onAddToQueue={handleAddToQueue}
                  onRemoveFromQueue={handleRemoveFromQueue}
                  onMoveQueueItem={handleMoveQueueItem}
                  onShuffleQueue={handleShuffleQueue}
                  onClearQueue={handleClearQueue}
                  onToggleFavorite={handleToggleFavorite}
                  onToggleCloak={handleToggleCloak}
                  onInspectArtwork={(track) => setInspectingTrackId(track.id)}
                  onCreatePlaylist={handleCreatePlaylist}
                  onAddToPlaylist={handleAddToPlaylist}
                  onAddManyToPlaylist={handleAddManyToPlaylist}
                  onRemoveFromPlaylist={handleRemoveFromPlaylist}
                  onDeletePlaylist={handleDeletePlaylist}
                  onSortPlaylistNumerically={handleSortPlaylistNumerically}
                  onImportToPlaylist={(playlistId) => {
                    targetPlaylistIdRef.current = playlistId;
                    playlistFileInputRef.current?.click();
                  }}
                  onPlayTrackList={handlePlayTrackList}
                  onDeleteTracks={handleDeleteTracks}
                  onTriggerAddAudio={() => fileInputRef.current?.click()}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* OPEN WALLPAPER VIEWPORT + COMPACT BOTTOM PLAYER */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-end px-2 sm:px-5 pt-2 pb-2 sm:pb-4 pointer-events-none">
        <div
          style={{ backgroundColor: hudBg }}
          className="pointer-events-auto mt-auto w-full max-w-2xl md:max-w-5xl xl:max-w-[1440px] 2xl:max-w-[1680px] mx-auto rounded-2xl border border-white/[0.1] backdrop-blur-md shadow-2xl overflow-hidden flex flex-col transition-all duration-200"
        >
          <BottomPlayerDock
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            currentTime={currentTime}
            volume={volume}
            isMuted={isMuted}
            shuffle={shuffle}
            repeatMode={repeatMode}
            zenMode={zenMode}
            visualizerMode={visualizerMode}
            visualizerSensitivity={visualizerSensitivity}
            visualizerColor={visualizerColor}
            visualizerDensity={visualizerDensity}
            visualizerGlow={visualizerGlow}
            onToggleZenMode={() => setZenMode((prev) => !prev)}
            onTogglePlay={handleTogglePlay}
            onStop={handleStop}
            onPrev={handlePrev}
            onNext={handleNext}
            onSeek={(secs) => {
              audioEngine.seek(secs);
              setCurrentTime(secs);
              savePositionForTrack(currentTrack, secs, true);
            }}
            onVolumeChange={(val) => {
              setVolume(val);
              setIsMuted(val === 0);
              audioEngine.setVolume(val);
            }}
            onToggleMute={() => {
              const nextMute = !isMuted;
              setIsMuted(nextMute);
              audioEngine.setVolume(nextMute ? 0 : volume);
            }}
            onToggleShuffle={() => setShuffle((prev) => !prev)}
            onCycleRepeat={() =>
              setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'))
            }
            onToggleFavorite={handleToggleFavorite}
            onInspectArtwork={(track) => setInspectingTrackId(track.id)}
          />
        </div>
      </main>

      {/* FULL-SCREEN AUDIOBOOK / TRACK ARTWORK PLAYER */}
      <NowPlayingArtView
        track={inspectingTrack}
        isCurrentTrack={Boolean(inspectingTrack && inspectingTrack.id === currentTrackId)}
        isPlaying={isPlaying}
        currentTime={currentTime}
        savedPosition={
          inspectingTrack ? getSavedTrackPosition(savedPositions, inspectingTrack) : 0
        }
        playbackRate={playbackRate}
        timeSpentSeconds={
          inspectingTrack ? getTrackListeningStat(listeningStats, inspectingTrack).secondsSpent : 0
        }
        visualizerMode={visualizerMode}
        visualizerSensitivity={visualizerSensitivity}
        visualizerColor={visualizerColor}
        visualizerDensity={visualizerDensity}
        visualizerGlow={visualizerGlow}
        onClose={() => setInspectingTrackId(null)}
        onTogglePlay={handleTogglePlay}
        onPlayTrack={(id) => handlePlayTrackDirect(id)}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={(secs) => {
          if (inspectingTrack && inspectingTrack.id !== currentTrackId) {
            savePositionForTrack(inspectingTrack, secs, true);
            handlePlayTrackDirect(inspectingTrack.id);
          } else {
            audioEngine.seek(secs);
            setCurrentTime(secs);
            savePositionForTrack(currentTrack, secs, true);
          }
        }}
        onChangePlaybackRate={(rate) => {
          setPlaybackRate(rate);
          audioEngine.setPlaybackRate(rate);
        }}
        onToggleFavorite={handleToggleFavorite}
        onToggleCloak={handleToggleCloak}
        onResetPosition={handleResetTrackPosition}
        onReplaceArtwork={handleReplaceTrackArtwork}
        onOpenEq={() => {
          setInspectingTrackId(null);
          setActiveTab('features');
          setActiveFeatureSection('eq');
          setZenMode(false);
        }}
        onOpenBackgroundSound={() => {
          setInspectingTrackId(null);
          setActiveTab('features');
          setActiveFeatureSection('background');
          setZenMode(false);
        }}
        onOpenQueue={() => {
          setInspectingTrackId(null);
          setZenMode(false);
          setActiveTab('queue');
        }}
        now={now}
        use24Hour={clockSettings.use24Hour}
        hasActiveClockReminder={hasActiveClockReminder}
        onOpenClock={() => {
          setInspectingTrackId(null);
          setActiveTab('features');
          setActiveFeatureSection('clock');
          setZenMode(false);
        }}
      />

      {/* CLOCK ALARM RINGING MODAL (full alarm) OR HOURLY CHIME BANNER */}
      {activeClockAlert && activeClockAlert.kind === 'alarm' && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Clock alarm ringing"
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-lg flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-[#0c0f17]/95 border border-amber-400/50 shadow-[0_28px_80px_rgba(0,0,0,0.9)] p-6 text-center space-y-5">
            <div className="mx-auto w-16 h-16 rounded-full bg-amber-400/20 border-2 border-amber-400/60 text-amber-300 flex items-center justify-center animate-pulse">
              <AlarmClock className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-[0.2em] text-amber-400/90 font-semibold">
                Clock Alarm Ringing
              </p>
              <p className="font-mono-tabular text-4xl font-bold tracking-tight text-zinc-100">
                {activeClockAlert.timeLabel}
              </p>
              <p className="text-sm font-medium text-zinc-200 pt-1 break-words">
                {activeClockAlert.body}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  stopAlarmLoop();
                  snoozedAlertRef.current = {
                    id: `${activeClockAlert.id}-snooze`,
                    title: activeClockAlert.title,
                    body: `${activeClockAlert.body} (Snoozed 5m)`,
                    triggerAtMs: Date.now() + 5 * 60 * 1000,
                    pauseAudio: activeClockAlert.pauseAudio,
                  };
                  setActiveClockAlert(null);
                }}
                className="h-11 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-zinc-100 text-xs font-semibold transition-colors"
              >
                Snooze 5 min
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAlarmLoop();
                  setActiveClockAlert(null);
                }}
                className="h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold transition-colors"
              >
                Stop Alarm
              </button>
            </div>
          </div>
        </div>
      )}

      {activeClockAlert && activeClockAlert.kind === 'hourly' && (
        <div
          role="alertdialog"
          aria-label="Hourly clock chime"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,420px)] rounded-2xl bg-[#0b0e15]/95 border border-amber-400/45 shadow-[0_20px_50px_rgba(0,0,0,0.85)] backdrop-blur-xl p-3.5 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-tabular text-xs font-bold text-amber-300">
                {activeClockAlert.timeLabel}
              </p>
              <p className="text-xs font-semibold text-zinc-100 truncate">
                {activeClockAlert.title}
              </p>
              <p className="text-[11px] text-zinc-300 mt-0.5 break-words">
                {activeClockAlert.body}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopAlarmLoop();
              setActiveClockAlert(null);
            }}
            className="h-7 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-semibold transition-colors shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* IMPORT NOTICE BANNER (EPUB / DAISY / ARCHIVE FEEDBACK) */}
      {importNotice && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-[65] max-w-[min(92vw,440px)] rounded-xl border px-3.5 py-2 text-xs shadow-2xl backdrop-blur-xl flex items-center gap-2.5 ${
            importNotice.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/45 text-rose-100'
              : 'bg-[#0b0e15]/95 border-amber-400/40 text-amber-200'
          }`}
        >
          <span className="flex-1 break-words">{importNotice.text}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            aria-label="Dismiss import notice"
            className="text-current opacity-75 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* DRAG-AND-DROP AUDIO OVERLAY */}
      {isDraggingAudio && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-amber-400 bg-zinc-950/90 px-8 py-6 text-center">
            <p className="font-display text-base font-semibold text-amber-300">
              Drop audio or audiobooks into Bill&apos;s Cave
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Supports MP3, M4B, AAC, FLAC, OGG, WAV, EPUB, and DAISY with chapters &amp; cover art.
            </p>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
