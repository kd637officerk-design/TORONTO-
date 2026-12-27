import { COVER_MIDNIGHT_ECHOES } from '../data/libraryData';
import {
  AlarmTone,
  BookTextSection,
  ClockReminderItem,
  ClockSettings,
  EqSettings,
  Playlist,
  QueueSlot,
  RepeatMode,
  Track,
  TrackChapter,
  TrackListeningStat,
  VisualizerMode,
  WallpaperAppearance,
  WallpaperPreset,
} from '../types/music';
import { inferAudioMimeType } from './audioMetadata';

const CLOCK_STORAGE_KEY = 'bills-cave-clock-settings-v1';

const POSITIONS_STORAGE_KEY = 'bills-cave-positions-v1';
const STATS_STORAGE_KEY = 'bills-cave-listening-stats-v1';
const STATE_STORAGE_KEY = 'bills-cave-player-state-v1';
const DB_NAME = 'bills-cave-db';
const DB_VERSION = 1;
const TRACK_STORE = 'tracks';
const WALLPAPER_STORE = 'wallpapers';

export interface PersistedPlayerState {
  lastTrackId: string | null;
  lastTrackPosition?: number;
  activeQueueId: string;
  queues: QueueSlot[];
  playlists: Playlist[];
  volume: number;
  isMuted: boolean;
  playbackRate?: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  eqSettings: EqSettings;
  appearance: WallpaperAppearance;
  bgTrackId?: string | null;
  bgVolume?: number;
  bgLoop?: boolean;
  visualizerMode?: VisualizerMode;
  visualizerSensitivity?: number;
  visualizerColor?: string;
  visualizerDensity?: number;
  visualizerGlow?: boolean;
  syncAccentColor?: boolean;
}

interface StoredTrackRecord {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  format: string;
  playbackMode?: 'audio' | 'speech';
  fingerprint?: string;
  hasOriginalArt?: boolean;
  isFavorite?: boolean;
  isCloaked?: boolean;
  chapters?: TrackChapter[];
  bookSections?: BookTextSection[];
  addedAt: number;
  audioBlob?: Blob;
  artworkBlob?: Blob;
}

interface StoredWallpaperRecord {
  id: string;
  name: string;
  subtitle: string;
  imageBlob: Blob;
}

export function buildTrackFingerprint(file: File): string {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export function buildLooseFingerprint(file: Pick<File, 'name' | 'size'>): string {
  return `${file.name}::${file.size}`;
}

export function getLooseFingerprintFromFingerprint(fingerprint?: string): string | undefined {
  if (!fingerprint) return undefined;
  const parts = fingerprint.split('::');
  if (parts.length >= 2) {
    return `${parts[0]}::${parts[1]}`;
  }
  return undefined;
}

export const DEFAULT_CLOCK_SETTINGS: ClockSettings = {
  use24Hour: false,
  hourlyChimeEnabled: false,
  soundChimeEnabled: true,
  systemNotificationEnabled: true,
  alarmTone: 'classic',
  reminders: [],
};

export function loadClockSettings(): ClockSettings {
  try {
    const raw = localStorage.getItem(CLOCK_STORAGE_KEY);
    if (!raw) return DEFAULT_CLOCK_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ClockSettings>;
    const reminders: ClockReminderItem[] = Array.isArray(parsed.reminders)
      ? parsed.reminders
          .filter(
            (r): r is ClockReminderItem =>
              Boolean(r) &&
              typeof r.id === 'string' &&
              typeof r.hour === 'number' &&
              typeof r.minute === 'number'
          )
          .map((r) => ({
            id: r.id,
            hour: Math.max(0, Math.min(23, Math.floor(r.hour))),
            minute: Math.max(0, Math.min(59, Math.floor(r.minute))),
            label: typeof r.label === 'string' && r.label.trim() ? r.label.trim() : 'Hour Alarm',
            enabled: Boolean(r.enabled),
            repeatDaily: r.repeatDaily !== false,
            pauseAudioOnTrigger: Boolean(r.pauseAudioOnTrigger),
          }))
      : [];

    const toneCandidate = parsed.alarmTone;
    const alarmTone: AlarmTone =
      toneCandidate === 'classic' || toneCandidate === 'chime' || toneCandidate === 'pulse'
        ? toneCandidate
        : 'classic';

    return {
      use24Hour: Boolean(parsed.use24Hour),
      hourlyChimeEnabled: Boolean(parsed.hourlyChimeEnabled),
      soundChimeEnabled: parsed.soundChimeEnabled !== false,
      systemNotificationEnabled: parsed.systemNotificationEnabled !== false,
      alarmTone,
      reminders,
    };
  } catch {
    return DEFAULT_CLOCK_SETTINGS;
  }
}

export function persistClockSettings(settings: ClockSettings) {
  try {
    localStorage.setItem(CLOCK_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSavedPositions(): Record<string, number> {
  try {
    const raw = localStorage.getItem(POSITIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function persistPositions(positions: Record<string, number>) {
  try {
    localStorage.setItem(POSITIONS_STORAGE_KEY, JSON.stringify(positions));
  } catch {
    // ignore storage quota errors
  }
}

export function getSavedTrackPosition(
  positions: Record<string, number>,
  track: Pick<Track, 'id' | 'fingerprint' | 'duration'>
): number {
  const byId = positions[track.id];
  const byFingerprint = track.fingerprint ? positions[track.fingerprint] : undefined;
  const looseKey = getLooseFingerprintFromFingerprint(track.fingerprint);
  const byLoose = looseKey ? positions[looseKey] : undefined;
  const candidate =
    typeof byId === 'number' && byId > 0
      ? byId
      : typeof byFingerprint === 'number' && byFingerprint > 0
        ? byFingerprint
        : typeof byLoose === 'number' && byLoose > 0
          ? byLoose
          : 0;
  if (!Number.isFinite(candidate) || candidate <= 0) return 0;
  if (track.duration > 0 && candidate >= track.duration - 0.5) return 0;
  return candidate;
}

export function getLocalDateKey(timestamp = Date.now()): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function loadListeningStats(): Record<string, TrackListeningStat> {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, TrackListeningStat> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Partial<TrackListeningStat>;
      const secondsSpent =
        typeof entry.secondsSpent === 'number' && Number.isFinite(entry.secondsSpent) && entry.secondsSpent >= 0
          ? entry.secondsSpent
          : 0;
      const sessions =
        typeof entry.sessions === 'number' && Number.isFinite(entry.sessions) && entry.sessions >= 0
          ? Math.floor(entry.sessions)
          : 0;
      const lastListenedAt =
        typeof entry.lastListenedAt === 'number' && Number.isFinite(entry.lastListenedAt)
          ? entry.lastListenedAt
          : 0;
      const dailySeconds: Record<string, number> = {};
      if (entry.dailySeconds && typeof entry.dailySeconds === 'object') {
        for (const [dk, dv] of Object.entries(entry.dailySeconds)) {
          if (typeof dv === 'number' && Number.isFinite(dv) && dv > 0) {
            dailySeconds[dk] = dv;
          }
        }
      }
      clean[key] = {
        secondsSpent,
        sessions,
        lastListenedAt,
        dailySeconds,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function persistListeningStats(stats: Record<string, TrackListeningStat>) {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage quota errors
  }
}

export function getTrackListeningStat(
  stats: Record<string, TrackListeningStat>,
  track: Pick<Track, 'id' | 'fingerprint'>
): TrackListeningStat {
  const byId = stats[track.id];
  if (byId) return byId;
  if (track.fingerprint && stats[track.fingerprint]) {
    return stats[track.fingerprint];
  }
  const looseKey = getLooseFingerprintFromFingerprint(track.fingerprint);
  if (looseKey && stats[looseKey]) {
    return stats[looseKey];
  }
  return { secondsSpent: 0, sessions: 0, lastListenedAt: 0, dailySeconds: {} };
}

export function loadPersistedPlayerState(): Partial<PersistedPlayerState> | null {
  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedPlayerState>;
  } catch {
    return null;
  }
}

export function savePersistedPlayerState(state: PersistedPlayerState) {
  try {
    localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TRACK_STORE)) {
        db.createObjectStore(TRACK_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(WALLPAPER_STORE)) {
        db.createObjectStore(WALLPAPER_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function resolveArtworkBlob(artworkUrl: string): Promise<Blob | undefined> {
  if (!artworkUrl.startsWith('blob:') && !artworkUrl.startsWith('data:')) {
    return undefined;
  }
  try {
    const res = await fetch(artworkUrl);
    return await res.blob();
  } catch {
    return undefined;
  }
}

export async function saveTrackToStorage(track: Track, audioBlob?: Blob | null) {
  let db: IDBDatabase | null = null;
  try {
    const artworkBlob = await resolveArtworkBlob(track.artwork);
    let storableAudio: Blob | undefined;

    if (audioBlob) {
      // Copy bytes into a standalone Blob for files <= 80MB so Android WebView / Chrome
      // file handles never become unreadable after the picker session closes.
      const mime = inferAudioMimeType(`${track.title}.${track.format.toLowerCase()}`, audioBlob.type);
      if (audioBlob.size > 0 && audioBlob.size <= 80 * 1024 * 1024) {
        const buf = await audioBlob.arrayBuffer();
        storableAudio = new Blob([buf], { type: mime });
      } else if (audioBlob.size > 0) {
        storableAudio = audioBlob.slice(0, audioBlob.size, mime);
      } else {
        storableAudio = audioBlob;
      }
    }

    db = await openDatabase();
    const record: StoredTrackRecord = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      format: track.format,
      playbackMode: track.playbackMode,
      fingerprint: track.fingerprint,
      hasOriginalArt: track.hasOriginalArt,
      isFavorite: track.isFavorite,
      isCloaked: track.isCloaked,
      chapters: track.chapters,
      bookSections: track.bookSections,
      addedAt: track.addedAt,
      audioBlob: storableAudio,
      artworkBlob,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(TRACK_STORE, 'readwrite');
      tx.objectStore(TRACK_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });
  } catch {
    // ignore IndexedDB quota or private-mode errors
  } finally {
    db?.close();
  }
}

export async function updateStoredTrackMetadata(track: Track) {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const existing = await new Promise<StoredTrackRecord | undefined>((resolve, reject) => {
      const tx = db!.transaction(TRACK_STORE, 'readonly');
      const req = tx.objectStore(TRACK_STORE).get(track.id);
      req.onsuccess = () => resolve(req.result as StoredTrackRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!existing) {
      return;
    }

    const artworkBlob =
      track.hasOriginalArt && (track.artwork.startsWith('blob:') || track.artwork.startsWith('data:'))
        ? (await resolveArtworkBlob(track.artwork)) ?? existing.artworkBlob
        : existing.artworkBlob;

    const updated: StoredTrackRecord = {
      ...existing,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      playbackMode: track.playbackMode ?? existing.playbackMode,
      hasOriginalArt: track.hasOriginalArt,
      isFavorite: track.isFavorite,
      isCloaked: track.isCloaked,
      chapters: track.chapters ?? existing.chapters,
      bookSections: track.bookSections ?? existing.bookSections,
      artworkBlob,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(TRACK_STORE, 'readwrite');
      tx.objectStore(TRACK_STORE).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });
  } catch {
    // ignore IndexedDB errors
  } finally {
    db?.close();
  }
}

export async function loadStoredTracks(): Promise<Track[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const records = await new Promise<StoredTrackRecord[]>((resolve, reject) => {
      const tx = db!.transaction(TRACK_STORE, 'readonly');
      const req = tx.objectStore(TRACK_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredTrackRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });

    const tracks: Track[] = [];
    for (const rec of records.sort((a, b) => b.addedAt - a.addedAt)) {
      const isSpeech = rec.playbackMode === 'speech';
      if (!isSpeech && !(rec.audioBlob instanceof Blob)) continue;
      tracks.push({
        id: rec.id,
        title: rec.title,
        artist: rec.artist,
        album: rec.album,
        duration: rec.duration,
        format: rec.format,
        playbackMode: rec.playbackMode,
        fingerprint: rec.fingerprint,
        hasOriginalArt: rec.hasOriginalArt,
        isFavorite: rec.isFavorite,
        isCloaked: rec.isCloaked,
        chapters: rec.chapters,
        bookSections: rec.bookSections,
        addedAt: rec.addedAt,
        sourceType: 'local' as const,
        audioUrl:
          rec.audioBlob instanceof Blob ? URL.createObjectURL(rec.audioBlob) : undefined,
        artwork:
          rec.artworkBlob instanceof Blob
            ? URL.createObjectURL(rec.artworkBlob)
            : COVER_MIDNIGHT_ECHOES,
      });
    }
    return tracks;
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

export async function saveWallpaperToStorage(preset: WallpaperPreset, imageBlob: Blob) {
  try {
    const db = await openDatabase();
    const record: StoredWallpaperRecord = {
      id: preset.id,
      name: preset.name,
      subtitle: preset.subtitle,
      imageBlob,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WALLPAPER_STORE, 'readwrite');
      tx.objectStore(WALLPAPER_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IndexedDB errors
  }
}

export async function loadStoredWallpapers(): Promise<WallpaperPreset[]> {
  try {
    const db = await openDatabase();
    const records = await new Promise<StoredWallpaperRecord[]>((resolve, reject) => {
      const tx = db.transaction(WALLPAPER_STORE, 'readonly');
      const req = tx.objectStore(WALLPAPER_STORE).getAll();
      req.onsuccess = () => resolve((req.result as StoredWallpaperRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    return records.map((rec) => ({
      id: rec.id,
      name: rec.name,
      subtitle: rec.subtitle,
      url: URL.createObjectURL(rec.imageBlob),
      isCustom: true,
    }));
  } catch {
    return [];
  }
}

export async function deleteTracksFromStorage(trackIds: string[]) {
  if (trackIds.length === 0) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(TRACK_STORE, 'readwrite');
      const store = tx.objectStore(TRACK_STORE);
      for (const id of trackIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });
  } catch {
    // ignore IndexedDB errors
  } finally {
    db?.close();
  }
}

export async function deleteWallpaperFromStorage(wallpaperId: string) {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(WALLPAPER_STORE, 'readwrite');
      tx.objectStore(WALLPAPER_STORE).delete(wallpaperId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });
  } catch {
    // ignore IndexedDB errors
  } finally {
    db?.close();
  }
}

export async function clearUploadedMediaKeepSettings(
  presetWallpaperIds: string[],
  fallbackQueues: QueueSlot[]
) {
  // Wipe saved audiobook timestamps & listening stats (belongs to uploaded tracks)
  try {
    localStorage.removeItem(POSITIONS_STORAGE_KEY);
    localStorage.removeItem(STATS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }

  // Update player state: clear uploaded tracks/playlists/queues/custom wallpaper selection
  // while keeping all settings (EQ, visualizer form/color/density/glow, appearance dimmer/blur/opacity, volume, shuffle, repeat, cloak PIN).
  try {
    const existing = loadPersistedPlayerState();
    if (existing) {
      const selectedWp = existing.appearance?.selectedId;
      const keepSelectedWp =
        selectedWp && presetWallpaperIds.includes(selectedWp)
          ? selectedWp
          : presetWallpaperIds[0] ?? 'obsidian-cave';

      savePersistedPlayerState({
        lastTrackId: null,
        lastTrackPosition: 0,
        activeQueueId: fallbackQueues[0]?.id ?? existing.activeQueueId ?? 'queue-main',
        queues: fallbackQueues.map((q) => ({ ...q, trackIds: [], currentIndex: 0 })),
        playlists: [],
        volume: existing.volume ?? 0.78,
        isMuted: existing.isMuted ?? false,
        playbackRate: existing.playbackRate ?? 1.0,
        shuffle: existing.shuffle ?? false,
        repeatMode: existing.repeatMode ?? 'all',
        eqSettings: existing.eqSettings ?? { bands: [0, 0, 0, 0, 0], preset: 'Flat', caveReverb: false },
        appearance: {
          selectedId: keepSelectedWp,
          dimmer: existing.appearance?.dimmer ?? 16,
          blur: existing.appearance?.blur ?? 0,
          panelOpacity: existing.appearance?.panelOpacity ?? 44,
        },
        bgTrackId: null,
        bgVolume: existing.bgVolume ?? 0.28,
        bgLoop: existing.bgLoop ?? true,
        visualizerMode: existing.visualizerMode ?? 'bars',
        visualizerSensitivity: existing.visualizerSensitivity ?? 1.1,
        visualizerColor: existing.visualizerColor ?? '#f59e0b',
        visualizerDensity: existing.visualizerDensity ?? 44,
        visualizerGlow: existing.visualizerGlow ?? true,
        syncAccentColor: existing.syncAccentColor ?? true,
      });
    }
  } catch {
    // ignore storage errors
  }

  // Clear IndexedDB stores for uploaded audio tracks & custom wallpapers
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction([TRACK_STORE, WALLPAPER_STORE], 'readwrite');
      tx.objectStore(TRACK_STORE).clear();
      tx.objectStore(WALLPAPER_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
    });
  } catch {
    // ignore IndexedDB errors
  } finally {
    db?.close();
  }
}
