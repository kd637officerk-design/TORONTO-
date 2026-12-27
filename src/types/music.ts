export type NavTab = 'queue' | 'tracks' | 'albums' | 'artists' | 'playlists' | 'stats' | 'features';

export type FeatureSection =
  | 'all'
  | 'visualizer'
  | 'background'
  | 'eq'
  | 'wallpaper'
  | 'sleep'
  | 'clock'
  | 'cloak'
  | 'platforms';

export type RepeatMode = 'off' | 'all' | 'one';

export type VisualizerMode =
  | 'bars'
  | 'pulse'
  | 'mirror'
  | 'wave'
  | 'radial'
  | 'peaks'
  | 'dots'
  | 'off';

export interface TrackChapter {
  id: string;
  title: string;
  startTime: number; // seconds
  endTime?: number; // seconds
}

export interface BookTextSection {
  id: string;
  title: string;
  text: string;
  startTime?: number; // proportional/linked seconds
  endTime?: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  artwork: string;
  format: string;
  sourceType: 'local';
  playbackMode?: 'audio' | 'speech';
  audioUrl?: string;
  fingerprint?: string;
  isFavorite?: boolean;
  isCloaked?: boolean;
  hasOriginalArt?: boolean;
  chapters?: TrackChapter[];
  bookSections?: BookTextSection[];
  addedAt: number;
}

export interface TrackListeningStat {
  secondsSpent: number;
  sessions: number;
  lastListenedAt: number;
  dailySeconds?: Record<string, number>;
}

export interface QueueSlot {
  id: string;
  name: string;
  trackIds: string[];
  currentIndex: number;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  seriesKey?: string;
  isAutoAudiobook?: boolean;
}

export interface WallpaperPreset {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  isCustom?: boolean;
}

export interface EqSettings {
  bands: [number, number, number, number, number]; // dB (-12 to +12)
  preset: string;
  caveReverb: boolean;
}

export interface WallpaperAppearance {
  selectedId: string;
  dimmer: number; // 0 to 85 (%)
  blur: number; // 0 to 20 (px)
  panelOpacity: number; // 30 to 90 (%)
}

export type AlarmTone = 'classic' | 'chime' | 'pulse';

export interface ClockReminderItem {
  id: string;
  hour: number; // 0 - 23
  minute: number; // 0 - 59
  label: string;
  enabled: boolean;
  repeatDaily: boolean;
  pauseAudioOnTrigger: boolean;
}

export interface ClockSettings {
  use24Hour: boolean;
  hourlyChimeEnabled: boolean;
  soundChimeEnabled: boolean;
  systemNotificationEnabled: boolean;
  alarmTone: AlarmTone;
  reminders: ClockReminderItem[];
}

