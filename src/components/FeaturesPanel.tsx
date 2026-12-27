import React, { useRef, useState } from 'react';
import {
  AlarmClock,
  AudioLines,
  Bell,
  BellRing,
  Clock,
  CloudRain,
  Download,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Lock,
  Monitor,
  Moon,
  Palette,
  Pause,
  Play,
  Plus,
  Shield,
  Sliders,
  Smartphone,
  Square,
  Trash2,
  Unlock,
  Upload,
  Volume2,
} from 'lucide-react';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../data/libraryData';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  AlarmTone,
  ClockReminderItem,
  ClockSettings,
  EqSettings,
  FeatureSection,
  Track,
  VisualizerMode,
  WallpaperAppearance,
  WallpaperPreset,
} from '../types/music';
import { formatDuration } from '../utils/audioEngine';
import { getRuntimeFormatSupportReport } from '../utils/audioMetadata';
import {
  CrossPlatformPermissionStatus,
  formatClockDate,
  formatClockWithSeconds,
  formatHourMinute,
  getNextReminderSummary,
  playClockChime,
} from '../utils/clockReminders';
import { ACCENT_COLOR_PRESETS } from '../utils/colorUtils';
import { AudioVisualizer } from './AudioVisualizer';

interface FeaturesPanelProps {
  activeSection: FeatureSection;
  onSelectSection: (section: FeatureSection) => void;
  onTriggerAddAudio: () => void;
  // EQ props
  eqSettings: EqSettings;
  onUpdateEqBands: (bands: [number, number, number, number, number], preset: string) => void;
  onToggleCaveReverb: () => void;
  // Wallpaper props
  wallpapers: WallpaperPreset[];
  appearance: WallpaperAppearance;
  onUpdateAppearance: (patch: Partial<WallpaperAppearance>) => void;
  onUploadWallpaper: (file: File) => void;
  onDeleteWallpaper: (wallpaperId: string) => void;
  // Sleep Timer props
  sleepRemaining: number | null;
  onSetSleepTimer: (minutes: number | null) => void;
  // Cloak Access props
  cloakedTracks: Track[];
  cloakPin: string;
  cloakUnlocked: boolean;
  onUnlockCloak: (pinAttempt: string) => boolean;
  onLockCloak: () => void;
  onSetCloakPin: (newPin: string) => void;
  onPlayCloakedTrack: (trackId: string) => void;
  onToggleCloak: (trackId: string) => void;
  onDeleteTracks: (trackIds: string[]) => void;
  onImportCloakedAudio: () => void;
  // Background ambient layer props
  libraryTracks: Track[];
  bgTrack: Track | null;
  bgPlaying: boolean;
  bgVolume: number;
  bgLoop: boolean;
  onSelectBgTrack: (trackId: string) => void;
  onToggleBgPlay: () => void;
  onStopBgTrack: () => void;
  onBgVolumeChange: (val: number) => void;
  onToggleBgLoop: () => void;
  onImportBgAudio: () => void;
  // Visualizer props
  visualizerMode: VisualizerMode;
  visualizerSensitivity: number;
  visualizerColor: string;
  visualizerDensity: number;
  visualizerGlow: boolean;
  syncAccentColor: boolean;
  isPlaying: boolean;
  onChangeVisualizerMode: (mode: VisualizerMode) => void;
  onChangeVisualizerSensitivity: (val: number) => void;
  onChangeVisualizerColor: (color: string) => void;
  onChangeVisualizerDensity: (density: number) => void;
  onToggleVisualizerGlow: () => void;
  onToggleSyncAccentColor: () => void;
  // Cleanup & Platforms props
  uploadedTracksCount: number;
  customWallpapersCount: number;
  onClearUploadedMedia: () => void;
  // Clock & Hour Reminder props
  now: Date;
  clockSettings: ClockSettings;
  notificationPermission: CrossPlatformPermissionStatus;
  onUpdateClockSettings: (patch: Partial<ClockSettings>) => void;
  onAddClockReminder: (reminder: Omit<ClockReminderItem, 'id'>) => void;
  onToggleClockReminder: (reminderId: string) => void;
  onDeleteClockReminder: (reminderId: string) => void;
  onRequestNotificationPermission: () => void;
  onTestClockReminder: () => void;
}

const SECTION_TABS: Array<{ id: FeatureSection; label: string }> = [
  { id: 'all', label: 'All Features' },
  { id: 'clock', label: 'Clock' },
  { id: 'visualizer', label: 'Visualizer' },
  { id: 'background', label: 'Background' },
  { id: 'eq', label: 'Cave EQ' },
  { id: 'wallpaper', label: 'Wallpapers' },
  { id: 'sleep', label: 'Sleep Timer' },
  { id: 'cloak', label: 'Cloak' },
  { id: 'platforms', label: 'Apps & Cleanup' },
];

export const FeaturesPanel: React.FC<FeaturesPanelProps> = ({
  activeSection,
  onSelectSection,
  onTriggerAddAudio,
  eqSettings,
  onUpdateEqBands,
  onToggleCaveReverb,
  wallpapers,
  appearance,
  onUpdateAppearance,
  onUploadWallpaper,
  onDeleteWallpaper,
  sleepRemaining,
  onSetSleepTimer,
  cloakedTracks,
  cloakPin,
  cloakUnlocked,
  onUnlockCloak,
  onLockCloak,
  onSetCloakPin,
  onPlayCloakedTrack,
  onToggleCloak,
  onDeleteTracks,
  onImportCloakedAudio,
  libraryTracks,
  bgTrack,
  bgPlaying,
  bgVolume,
  bgLoop,
  onSelectBgTrack,
  onToggleBgPlay,
  onStopBgTrack,
  onBgVolumeChange,
  onToggleBgLoop,
  onImportBgAudio,
  visualizerMode,
  visualizerSensitivity,
  visualizerColor,
  visualizerDensity,
  visualizerGlow,
  syncAccentColor,
  isPlaying,
  onChangeVisualizerMode,
  onChangeVisualizerSensitivity,
  onChangeVisualizerColor,
  onChangeVisualizerDensity,
  onToggleVisualizerGlow,
  onToggleSyncAccentColor,
  uploadedTracksCount,
  customWallpapersCount,
  onClearUploadedMedia,
  now,
  clockSettings,
  notificationPermission,
  onUpdateClockSettings,
  onAddClockReminder,
  onToggleClockReminder,
  onDeleteClockReminder,
  onRequestNotificationPermission,
  onTestClockReminder,
}) => {
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [newPinDraft, setNewPinDraft] = useState('');
  const [editingPin, setEditingPin] = useState(false);
  const [customHours, setCustomHours] = useState('0');
  const [customMinutes, setCustomMinutes] = useState('25');
  const [showInstallInline, setShowInstallInline] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const [reminderTimeInput, setReminderTimeInput] = useState(() => {
    const nextHr = (new Date().getHours() + 1) % 24;
    return `${nextHr.toString().padStart(2, '0')}:00`;
  });
  const [reminderLabel, setReminderLabel] = useState('');
  const [reminderDaily, setReminderDaily] = useState(true);
  const [reminderPauseAudio, setReminderPauseAudio] = useState(false);

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const standaloneUrl = typeof window !== 'undefined' ? window.location.origin : '/';

  const parsedHrs = Math.max(0, Math.min(24, Number.parseInt(customHours, 10) || 0));
  const parsedMins = Math.max(0, Math.min(1440, Number.parseInt(customMinutes, 10) || 0));
  const customTotalMinutes = parsedHrs * 60 + parsedMins;

  const showAll = activeSection === 'all';

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top Toolbar Inside the Window: Quick Actions + Feature Tabs */}
      <div className="px-4 py-2.5 border-b border-white/[0.08] space-y-2.5 shrink-0 bg-white/[0.02]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onTriggerAddAudio}
            className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Audio &amp; Audiobooks</span>
          </button>

          {!isInstalled && (
            <button
              type="button"
              onClick={() => {
                if (isInstallable) {
                  void install();
                } else {
                  setShowInstallInline((prev) => !prev);
                }
              }}
              className={`h-8 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                showInstallInline
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-zinc-200'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{isInstallable ? 'Install App' : 'Install Guide'}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {SECTION_TABS.map((tab) => {
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectSection(tab.id)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                  active
                    ? 'bg-amber-400 text-zinc-950 font-semibold'
                    : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Unified Features Body */}
      <div className="flex-1 min-h-0 overflow-y-auto cave-scroll p-3.5 sm:p-4 space-y-4">
        {/* Inline Install App Card (no separate popup) */}
        {showInstallInline && !isInstalled && (
          <div className="rounded-xl bg-white/[0.04] border border-amber-400/30 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Bill's Cave app icon"
                  className="w-10 h-10 rounded-lg border border-white/15 object-cover"
                />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    Install Bill&apos;s Cave
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Windows &amp; Android App Icon Ready
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallInline(false)}
                className="text-[11px] text-zinc-400 hover:text-zinc-200 px-2 py-1 rounded bg-white/[0.05]"
              >
                Hide
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-lg bg-amber-400/10 border border-amber-400/25 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] text-amber-200">
                  Open the standalone app tab first to install with the Bill&apos;s Cave icon.
                </p>
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-7 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-[11px] flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Tab</span>
                </a>
              </div>
            )}

            <p className="text-[11px] text-zinc-300 leading-relaxed">
              {isIOS
                ? 'Open the standalone tab in Safari, then tap Share → Add to Home Screen.'
                : 'In Chrome or Edge on Windows or Android, click the Install icon in the address bar or browser menu → Install Bill’s Cave.'}
            </p>

            <div className="flex items-center gap-2">
              <a
                href="/favicon.ico"
                download="bills-cave-windows.ico"
                className="flex-1 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3 h-3 text-amber-400" />
                <span>Windows .ICO</span>
              </a>
              <a
                href="/pwa-512x512.png"
                download="bills-cave-android-512.png"
                className="flex-1 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3 h-3 text-amber-400" />
                <span>Android .PNG</span>
              </a>
            </div>
          </div>
        )}

        <div className={`grid gap-3.5 ${showAll ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
          {/* 1. AUDIO VISUALIZER & CUSTOM COLOR */}
          {(showAll || activeSection === 'visualizer') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3.5">
              <div className="flex items-center gap-2">
                <AudioLines className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    Audio Visualizer &amp; Color
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Forms, pulse, density, glow, and player accent color.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black/55 border border-white/[0.08] p-2.5 h-28 flex items-center justify-center overflow-hidden">
                {visualizerMode === 'off' ? (
                  <p className="text-xs text-zinc-500">Visualizer is turned off</p>
                ) : (
                  <AudioVisualizer
                    mode={visualizerMode}
                    isPlaying={isPlaying}
                    sensitivity={visualizerSensitivity}
                    color={visualizerColor}
                    barCount={visualizerDensity}
                    glow={visualizerGlow}
                    className="w-full h-22"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-zinc-300">Visualizer Form</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'bars', label: 'Bars' },
                      { id: 'pulse', label: 'Pulse' },
                      { id: 'mirror', label: 'Mirror' },
                      { id: 'wave', label: 'Wave' },
                      { id: 'radial', label: 'Radial' },
                      { id: 'peaks', label: 'Peaks' },
                      { id: 'dots', label: 'Dots' },
                      { id: 'off', label: 'Off' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeVisualizerMode(opt.id)}
                      className={`h-8 rounded-lg text-[11px] font-medium transition-colors ${
                        visualizerMode === opt.id
                          ? 'bg-amber-400 text-zinc-950 font-semibold'
                          : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1 border-t border-white/[0.08]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-amber-400" />
                    <span>Custom Color</span>
                  </span>
                  <span className="font-mono-tabular text-[10px] text-zinc-400 uppercase">
                    {visualizerColor === 'rainbow' ? 'Spectrum' : visualizerColor}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_COLOR_PRESETS.map((preset) => {
                    const isSelected = visualizerColor.toLowerCase() === preset.id.toLowerCase();
                    const isRainbow = preset.id === 'rainbow';
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeVisualizerColor(preset.id)}
                        title={preset.name}
                        aria-label={`Select color ${preset.name}`}
                        style={{
                          background: isRainbow
                            ? 'conic-gradient(from 0deg, #f43f5e, #f59e0b, #10b981, #06b6d4, #a855f7, #f43f5e)'
                            : preset.id,
                        }}
                        className={`w-6 h-6 rounded-full border-2 transition-transform ${
                          isSelected
                            ? 'border-white scale-110 shadow-[0_0_0_2px_rgba(255,255,255,0.28)]'
                            : 'border-white/20 hover:scale-105'
                        }`}
                      />
                    );
                  })}

                  <label
                    title="Pick any custom hex color"
                    className="h-6 px-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[10px] font-medium text-zinc-200 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/30"
                      style={{
                        backgroundColor:
                          visualizerColor === 'rainbow' ? '#f59e0b' : visualizerColor,
                      }}
                    />
                    <span>Custom</span>
                    <input
                      type="color"
                      value={visualizerColor === 'rainbow' ? '#f59e0b' : visualizerColor}
                      onChange={(e) => onChangeVisualizerColor(e.target.value)}
                      aria-label="Pick custom visualizer color"
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[11px] text-zinc-300">Apply color to player controls</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={syncAccentColor}
                    onClick={onToggleSyncAccentColor}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                      syncAccentColor ? 'bg-amber-400' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                        syncAccentColor ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-1.5 border-t border-white/[0.08]">
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-zinc-300 w-20 shrink-0">Sensitivity</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2.2}
                    step={0.1}
                    value={visualizerSensitivity}
                    onChange={(e) => onChangeVisualizerSensitivity(Number(e.target.value))}
                    aria-label="Visualizer sensitivity"
                    className="cave-slider flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-amber-300 w-9 text-right shrink-0">
                    {visualizerSensitivity.toFixed(1)}x
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-zinc-300 w-20 shrink-0">Detail / Bars</span>
                  <input
                    type="range"
                    min={16}
                    max={80}
                    step={4}
                    value={visualizerDensity}
                    onChange={(e) => onChangeVisualizerDensity(Number(e.target.value))}
                    aria-label="Visualizer bar density"
                    className="cave-slider flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-amber-300 w-9 text-right shrink-0">
                    {visualizerDensity}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[11px] text-zinc-300">Neon Glow Aura</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={visualizerGlow}
                    onClick={onToggleVisualizerGlow}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                      visualizerGlow ? 'bg-amber-400' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                        visualizerGlow ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 2. BACKGROUND SOUND LAYER */}
          {(showAll || activeSection === 'background') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <CloudRain className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    Background Sound Layer
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Play rain, storm, or music softly behind your audiobook.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5 space-y-2.5">
                {bgTrack ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <img
                        src={bgTrack.artwork}
                        alt={bgTrack.title}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-amber-300 truncate">
                          {bgTrack.title}
                        </p>
                        <p className="text-[10px] text-zinc-400 truncate">
                          {bgPlaying ? 'Playing in background' : 'Paused'} · {bgTrack.artist}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={onToggleBgPlay}
                        aria-label={bgPlaying ? 'Pause background sound' : 'Play background sound'}
                        className="w-7 h-7 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 flex items-center justify-center transition-colors"
                      >
                        {bgPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={onStopBgTrack}
                        aria-label="Stop and clear background sound"
                        className="w-7 h-7 rounded-full bg-white/[0.07] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 flex items-center justify-center transition-colors"
                      >
                        <Square className="w-3 h-3 fill-current" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-400">
                    No background sound active. Upload rain, storm, or pick from library below.
                  </p>
                )}

                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-[11px] text-zinc-300 w-18 shrink-0">Bg Volume</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={bgVolume}
                    onChange={(e) => onBgVolumeChange(Number(e.target.value))}
                    aria-label="Background sound volume"
                    className="cave-slider flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-amber-300 w-8 text-right shrink-0">
                    {Math.round(bgVolume * 100)}%
                  </span>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06]">
                  <span className="text-[11px] text-zinc-300">Loop behind audiobook</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={bgLoop}
                    onClick={onToggleBgLoop}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                      bgLoop ? 'bg-amber-400' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                        bgLoop ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onImportBgAudio}
                className="w-full h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Upload Rain, Storm, or Ambient Song</span>
              </button>

              <div className="space-y-1">
                <p className="text-[11px] text-zinc-400">
                  Or pick from your library ({libraryTracks.length})
                </p>
                <div className="max-h-32 overflow-y-auto cave-scroll space-y-1">
                  {libraryTracks.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-zinc-500">
                      Upload any rain, storm, or music track to layer it here.
                    </p>
                  ) : (
                    libraryTracks.map((t) => {
                      const isSelected = bgTrack?.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectBgTrack(t.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-left transition-colors ${
                            isSelected
                              ? 'bg-amber-400/15 border border-amber-400/35 text-amber-200'
                              : 'bg-white/[0.03] hover:bg-white/[0.08] border border-transparent text-zinc-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <img
                              src={t.artwork}
                              alt={t.title}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded object-cover border border-white/10 shrink-0"
                            />
                            <p className="text-[11px] font-medium truncate">{t.title}</p>
                          </div>
                          <span className="text-[10px] font-medium text-amber-400 shrink-0">
                            {isSelected && bgPlaying ? 'Playing' : 'Use'}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 3. CAVE ACOUSTICS & 5-BAND EQ */}
          {(showAll || activeSection === 'eq') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    Cave Acoustics &amp; 5-Band EQ
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Real-time Web Audio shaping across every track.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Object.entries(EQ_PRESETS).map(([name, bands]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => onUpdateEqBands([...bands], name)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      eqSettings.preset === name
                        ? 'bg-amber-400 text-zinc-950 font-semibold'
                        : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {EQ_FREQUENCIES.map((freq, idx) => {
                  const val = eqSettings.bands[idx];
                  return (
                    <div key={freq} className="flex items-center gap-2.5">
                      <span className="font-mono-tabular text-[11px] text-zinc-400 w-11 shrink-0">
                        {freq}
                      </span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={val}
                        onChange={(e) => {
                          const next = [...eqSettings.bands] as [
                            number,
                            number,
                            number,
                            number,
                            number,
                          ];
                          next[idx] = Number(e.target.value);
                          onUpdateEqBands(next, 'Custom');
                        }}
                        aria-label={`${freq} gain`}
                        className="cave-slider flex-1"
                      />
                      <span className="font-mono-tabular text-[11px] text-amber-300 w-12 text-right shrink-0">
                        {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)} dB
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                <div>
                  <p className="text-xs font-medium text-zinc-100">Cave Spatial Reverb</p>
                  <p className="text-[11px] text-zinc-400">Subtle stereo cavern reflection.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={eqSettings.caveReverb}
                  onClick={onToggleCaveReverb}
                  className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                    eqSettings.caveReverb ? 'bg-amber-400' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-zinc-950 transition-transform ${
                      eqSettings.caveReverb ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </section>
          )}

          {/* 4. WALLPAPER & GLASS STUDIO */}
          {(showAll || activeSection === 'wallpaper') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">
                    Wallpaper &amp; Glass Studio
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Background wallpaper, dimmer, blur, and glass opacity.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {wallpapers.map((wp) => {
                  const isSelected = wp.id === appearance.selectedId;
                  return (
                    <div
                      key={wp.id}
                      className={`relative group rounded-lg overflow-hidden border transition-all ${
                        isSelected
                          ? 'border-amber-400 ring-1 ring-amber-400/50'
                          : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onUpdateAppearance({ selectedId: wp.id })}
                        className="w-full text-left block"
                      >
                        <div className="aspect-video w-full bg-zinc-900 overflow-hidden">
                          <img
                            src={wp.url}
                            alt={wp.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="px-2 py-1 bg-black/40">
                          <p className="text-[10px] font-medium text-zinc-100 truncate">
                            {wp.name}
                          </p>
                        </div>
                      </button>
                      {wp.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteWallpaper(wp.id)}
                          title={`Delete wallpaper ${wp.name}`}
                          aria-label={`Delete wallpaper ${wp.name}`}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/70 hover:bg-rose-500/80 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadWallpaper(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="w-full h-8 px-3 rounded-lg border border-dashed border-white/20 hover:border-amber-400/60 bg-white/[0.03] hover:bg-white/[0.06] text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  <span>Upload Custom Wallpaper</span>
                </button>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-zinc-300 w-22 shrink-0">Panel Opacity</span>
                  <input
                    type="range"
                    min={20}
                    max={88}
                    step={1}
                    value={appearance.panelOpacity}
                    onChange={(e) => onUpdateAppearance({ panelOpacity: Number(e.target.value) })}
                    className="cave-slider flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-amber-300 w-9 text-right">
                    {appearance.panelOpacity}%
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-zinc-300 w-22 shrink-0">Dimmer</span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={1}
                    value={appearance.dimmer}
                    onChange={(e) => onUpdateAppearance({ dimmer: Number(e.target.value) })}
                    className="cave-slider flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-amber-300 w-9 text-right">
                    {appearance.dimmer}%
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] text-zinc-300 w-22 shrink-0">Blur</span>
                  <input
                    type="range"
                    min={0}
                    max={16}
                    step={1}
                    value={appearance.blur}
                    onChange={(e) => onUpdateAppearance({ blur: Number(e.target.value) })}
                    className="cave-slider flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-amber-300 w-9 text-right">
                    {appearance.blur}px
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* 5. CUSTOMIZABLE SLEEP TIMER */}
          {(showAll || activeSection === 'sleep') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <Moon className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">Sleep Timer</h3>
                  <p className="text-[11px] text-zinc-400">
                    {sleepRemaining !== null
                      ? `Pausing playback in ${formatDuration(sleepRemaining)}`
                      : 'Pause audiobook & background sound automatically.'}
                  </p>
                </div>
              </div>

              {sleepRemaining !== null && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-400/10 border border-amber-400/25 px-3 py-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-amber-300/80">
                      Remaining
                    </p>
                    <p className="font-mono-tabular text-sm font-semibold text-amber-300">
                      {formatDuration(sleepRemaining)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextMins = Math.max(1, Math.round(sleepRemaining / 60) - 5);
                        onSetSleepTimer(nextMins);
                      }}
                      className="h-7 px-2 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-medium text-zinc-200 transition-colors"
                    >
                      -5m
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMins = Math.round(sleepRemaining / 60) + 5;
                        onSetSleepTimer(nextMins);
                      }}
                      className="h-7 px-2 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-medium text-zinc-200 transition-colors"
                    >
                      +5m
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetSleepTimer(null)}
                      className="h-7 px-2 rounded bg-rose-500/20 hover:bg-rose-500/30 text-[11px] font-medium text-rose-200 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5">
                {[null, 15, 30, 45, 60, 90].map((mins) => {
                  const label = mins === null ? 'Off' : `${mins} min`;
                  const isSelected =
                    (mins === null && sleepRemaining === null) ||
                    (mins !== null &&
                      sleepRemaining !== null &&
                      Math.ceil(sleepRemaining / 60) === mins);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => onSetSleepTimer(mins)}
                      className={`h-8 rounded-lg text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'bg-amber-400 text-zinc-950 font-semibold'
                          : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (customTotalMinutes <= 0) return;
                  onSetSleepTimer(customTotalMinutes);
                }}
                className="pt-2 border-t border-white/[0.08] space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-200">Custom Timer</span>
                  <span className="font-mono-tabular text-[10px] text-zinc-400">
                    {customTotalMinutes > 0
                      ? `${Math.floor(customTotalMinutes / 60)}h ${customTotalMinutes % 60}m`
                      : 'Enter duration'}
                  </span>
                </div>
                <div className="flex items-end gap-2">
                  <label className="flex-1 space-y-1">
                    <span className="block text-[10px] text-zinc-400">Hours</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={24}
                      value={customHours}
                      onChange={(e) => setCustomHours(e.target.value)}
                      aria-label="Custom sleep timer hours"
                      className="w-full h-8 px-2.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono-tabular text-zinc-100 focus:outline-none focus:border-amber-400"
                    />
                  </label>
                  <label className="flex-1 space-y-1">
                    <span className="block text-[10px] text-zinc-400">Minutes</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={1440}
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(e.target.value)}
                      aria-label="Custom sleep timer minutes"
                      className="w-full h-8 px-2.5 rounded-lg bg-black/40 border border-white/15 text-xs font-mono-tabular text-zinc-100 focus:outline-none focus:border-amber-400"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={customTotalMinutes <= 0}
                    className="h-8 px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-zinc-950 font-semibold text-xs transition-colors shrink-0"
                  >
                    Set
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* 5B. CLOCK & HOUR ALARMS (PC + ANDROID) */}
          {(showAll || activeSection === 'clock') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlarmClock className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <h3 className="font-display text-xs font-semibold text-zinc-100">
                      Clock &amp; Hour Alarms
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      Rings continuously until stopped or snoozed — works on PC &amp; Android.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateClockSettings({ use24Hour: !clockSettings.use24Hour })}
                    className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-mono-tabular text-zinc-200 transition-colors"
                  >
                    {clockSettings.use24Hour ? '24H' : '12H'}
                  </button>
                  <button
                    type="button"
                    onClick={onTestClockReminder}
                    className="h-7 px-2.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-amber-300 text-[11px] font-medium flex items-center gap-1 transition-colors"
                  >
                    <BellRing className="w-3 h-3" />
                    <span>Test Alarm</span>
                  </button>
                </div>
              </div>

              {/* Live Digital Clock Hero + Next Alarm */}
              <div className="rounded-lg bg-black/35 border border-white/[0.08] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-mono-tabular text-2xl sm:text-3xl font-bold tracking-tight text-amber-300">
                    {formatClockWithSeconds(now, clockSettings.use24Hour)}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {formatClockDate(now)}
                  </p>
                </div>

                <div className="flex flex-col items-start sm:items-end gap-1.5">
                  <span className="text-[11px] text-zinc-300">
                    {getNextReminderSummary(clockSettings, now) ?? 'No alarms armed'}
                  </span>
                  {notificationPermission !== 'granted' ? (
                    <button
                      type="button"
                      onClick={onRequestNotificationPermission}
                      className="h-7 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Bell className="w-3 h-3" />
                      <span>Enable PC &amp; Android Alarms</span>
                    </button>
                  ) : (
                    <span className="text-[10px] font-medium text-emerald-400">
                      PC &amp; Android Alarms Ready
                    </span>
                  )}
                </div>
              </div>

              {/* Hourly & Delivery Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClockSettings({
                      hourlyChimeEnabled: !clockSettings.hourlyChimeEnabled,
                    })
                  }
                  aria-pressed={clockSettings.hourlyChimeEnabled}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                    clockSettings.hourlyChimeEnabled
                      ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-[11px] font-semibold">Chime Every Hour (:00)</p>
                  <p className="text-[10px] opacity-80">
                    {clockSettings.hourlyChimeEnabled ? 'Active on the hour' : 'Off'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateClockSettings({
                      soundChimeEnabled: !clockSettings.soundChimeEnabled,
                    })
                  }
                  aria-pressed={clockSettings.soundChimeEnabled}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                    clockSettings.soundChimeEnabled
                      ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-[11px] font-semibold">Alarm Ring Sound</p>
                  <p className="text-[10px] opacity-80">
                    {clockSettings.soundChimeEnabled ? 'Loops until stopped' : 'Silent visual'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateClockSettings({
                      systemNotificationEnabled: !clockSettings.systemNotificationEnabled,
                    })
                  }
                  aria-pressed={clockSettings.systemNotificationEnabled}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                    clockSettings.systemNotificationEnabled
                      ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className="text-[11px] font-semibold">OS Background Alarms</p>
                  <p className="text-[10px] opacity-80">
                    {clockSettings.systemNotificationEnabled ? 'PC & Android enabled' : 'In-app only'}
                  </p>
                </button>
              </div>

              {/* Alarm Sound Tone Picker */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.03] border border-white/[0.08] px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-medium">Alarm Sound</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'classic', label: 'Classic Beep' },
                      { id: 'chime', label: 'Bell Chime' },
                      { id: 'pulse', label: 'Cave Gong' },
                    ] as Array<{ id: AlarmTone; label: string }>
                  ).map((tone) => {
                    const selected = clockSettings.alarmTone === tone.id;
                    return (
                      <button
                        key={tone.id}
                        type="button"
                        onClick={() => {
                          onUpdateClockSettings({ alarmTone: tone.id });
                          playClockChime(tone.id);
                        }}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors ${
                          selected
                            ? 'bg-amber-400 text-zinc-950 font-semibold'
                            : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                        }`}
                      >
                        {tone.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Specific Hour Alarm */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const [hhRaw, mmRaw] = reminderTimeInput.split(':');
                  const hour = Math.max(0, Math.min(23, Number.parseInt(hhRaw, 10) || 0));
                  const minute = Math.max(0, Math.min(59, Number.parseInt(mmRaw, 10) || 0));
                  onAddClockReminder({
                    hour,
                    minute,
                    label: reminderLabel.trim() || 'Hour Alarm',
                    enabled: true,
                    repeatDaily: reminderDaily,
                    pauseAudioOnTrigger: reminderPauseAudio,
                  });
                  setReminderLabel('');
                }}
                className="rounded-lg bg-white/[0.03] border border-white/[0.08] p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-200">
                    Set Hour Alarm
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {[7, 8, 12, 18, 22].map((hr) => {
                      const val = `${hr.toString().padStart(2, '0')}:00`;
                      return (
                        <button
                          key={hr}
                          type="button"
                          onClick={() => setReminderTimeInput(val)}
                          className="h-6 px-2 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[10px] font-mono-tabular text-zinc-300"
                        >
                          {formatHourMinute(hr, 0, clockSettings.use24Hour)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="time"
                    value={reminderTimeInput}
                    onChange={(e) => setReminderTimeInput(e.target.value)}
                    required
                    aria-label="Reminder hour and minute"
                    className="sm:col-span-4 h-8 px-2.5 rounded-lg bg-black/45 border border-white/15 text-xs font-mono-tabular text-zinc-100 focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={reminderLabel}
                    onChange={(e) => setReminderLabel(e.target.value)}
                    placeholder="Reminder note (e.g., Check the time, Take break)"
                    maxLength={60}
                    aria-label="Reminder note"
                    className="sm:col-span-6 h-8 px-2.5 rounded-lg bg-black/45 border border-white/15 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-300">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reminderDaily}
                      onChange={(e) => setReminderDaily(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Repeat daily</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reminderPauseAudio}
                      onChange={(e) => setReminderPauseAudio(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>Auto-pause audio when reminder hits</span>
                  </label>
                </div>
              </form>

              {/* Saved Reminders List */}
              {clockSettings.reminders.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto cave-scroll">
                  {clockSettings.reminders.map((rem) => (
                    <div
                      key={rem.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                        rem.enabled
                          ? 'bg-white/[0.05] border-white/[0.12]'
                          : 'bg-white/[0.02] border-white/[0.05] opacity-60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleClockReminder(rem.id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <span
                          className={`font-mono-tabular text-xs font-bold shrink-0 ${
                            rem.enabled ? 'text-amber-300' : 'text-zinc-400'
                          }`}
                        >
                          {formatHourMinute(rem.hour, rem.minute, clockSettings.use24Hour)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-zinc-100 truncate">{rem.label}</p>
                          <p className="text-[10px] text-zinc-400 truncate">
                            {rem.repeatDaily ? 'Daily' : 'One-time'}
                            {rem.pauseAudioOnTrigger ? ' · Auto-pauses audio' : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleClockReminder(rem.id)}
                          className={`h-6 px-2 rounded text-[10px] font-semibold transition-colors ${
                            rem.enabled
                              ? 'bg-amber-400 text-zinc-950'
                              : 'bg-white/[0.08] text-zinc-300'
                          }`}
                        >
                          {rem.enabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteClockReminder(rem.id)}
                          aria-label={`Delete ${rem.label}`}
                          className="w-7 h-7 flex items-center justify-center rounded text-zinc-500 hover:text-rose-400 hover:bg-white/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 6. CLOAK ACCESS VAULT */}
          {(showAll || activeSection === 'cloak') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h3 className="font-display text-xs font-semibold text-zinc-100">Cloak Access</h3>
                  <p className="text-[11px] text-zinc-400">
                    {cloakedTracks.length} {cloakedTracks.length === 1 ? 'song' : 'songs'} hidden
                    from public tabs.
                  </p>
                </div>
              </div>

              {!cloakUnlocked ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const ok = onUnlockCloak(pinInput);
                    if (!ok) {
                      setPinError('Incorrect PIN');
                    } else {
                      setPinInput('');
                      setPinError('');
                    }
                  }}
                  className="space-y-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] p-3"
                >
                  <div className="flex items-center gap-2 text-[11px] text-zinc-300">
                    <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      {cloakPin
                        ? 'Enter your Cloak PIN to view and play cloaked songs.'
                        : 'Cloak Access is currently locked.'}
                    </span>
                  </div>

                  {cloakPin && (
                    <div className="space-y-1">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        value={pinInput}
                        onChange={(e) => {
                          setPinInput(e.target.value);
                          setPinError('');
                        }}
                        placeholder="Enter PIN..."
                        aria-label="Cloak Access PIN"
                        className="w-full h-8 px-3 rounded-lg bg-black/40 border border-white/15 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
                      />
                      {pinError && <p className="text-[11px] text-rose-400">{pinError}</p>}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock Cloak Access</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={onImportCloakedAudio}
                      className="h-7 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Import to Cloak</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingPin((prev) => !prev)}
                        className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[11px] text-zinc-200 transition-colors"
                      >
                        {cloakPin ? 'Change PIN' : 'Set PIN'}
                      </button>
                      <button
                        type="button"
                        onClick={onLockCloak}
                        className="h-7 px-2.5 rounded-lg bg-white/[0.07] hover:bg-rose-500/20 hover:text-rose-300 text-[11px] text-zinc-200 flex items-center gap-1 transition-colors"
                      >
                        <Lock className="w-3 h-3" />
                        <span>Lock</span>
                      </button>
                    </div>
                  </div>

                  {editingPin && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onSetCloakPin(newPinDraft.trim());
                        setNewPinDraft('');
                        setEditingPin(false);
                      }}
                      className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.04] border border-white/10"
                    >
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        value={newPinDraft}
                        onChange={(e) => setNewPinDraft(e.target.value)}
                        placeholder="New PIN (blank = no PIN)"
                        aria-label="New Cloak PIN"
                        className="flex-1 h-7 px-2.5 rounded bg-black/40 border border-white/15 text-xs text-zinc-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        className="h-7 px-3 rounded bg-amber-400 text-zinc-950 text-xs font-semibold"
                      >
                        Save
                      </button>
                    </form>
                  )}

                  <div className="max-h-36 overflow-y-auto cave-scroll space-y-1">
                    {cloakedTracks.length === 0 ? (
                      <div className="py-4 text-center rounded-lg border border-dashed border-white/10">
                        <p className="text-[11px] text-zinc-300">No cloaked songs yet</p>
                      </div>
                    ) : (
                      cloakedTracks.map((track) => (
                        <div
                          key={track.id}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => onPlayCloakedTrack(track.id)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left"
                          >
                            <img
                              src={track.artwork}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded object-cover border border-white/10 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-medium text-zinc-100 truncate">
                                {track.title}
                              </p>
                              <p className="text-[10px] text-zinc-400 truncate">
                                {track.artist} · {formatDuration(track.duration)}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onPlayCloakedTrack(track.id)}
                              aria-label="Play cloaked song"
                              className="w-7 h-7 flex items-center justify-center rounded-md text-amber-400 hover:bg-white/10"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleCloak(track.id)}
                              title="Restore to public library"
                              aria-label="Restore to public library"
                              className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/10"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTracks([track.id])}
                              title={`Delete ${track.title}`}
                              aria-label={`Delete ${track.title}`}
                              className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-500 hover:text-rose-400 hover:bg-white/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 7. ANDROID APK, WINDOWS DESKTOP & UPLOAD CLEANUP */}
          {(showAll || activeSection === 'platforms') && (
            <section className="rounded-xl bg-white/[0.03] border border-white/[0.09] p-3.5 space-y-3 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <h3 className="font-display text-xs font-semibold text-zinc-100">
                      Android APK, Windows &amp; Storage Cleanup
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      In-place upgrades, Android notification controls, and non-settings media cleanup.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-white/[0.04] border border-white/[0.08] p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                    <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Android APK Ready</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Includes native Android foreground Media Notification controls (Prev, -15s, Play/Pause, +15s, Next, lockscreen scrubber &amp; cover art) plus persistent signing &amp; version bumps for in-place updates without uninstalling.
                  </p>
                </div>

                <div className="rounded-lg bg-white/[0.04] border border-white/[0.08] p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                    <Monitor className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Windows Desktop Ready</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Configured for Windows Setup (.exe) &amp; Portable (.exe) with a locked App ID/GUID so new versions upgrade directly over the existing install while preserving your settings and library.
                  </p>
                </div>
              </div>

              <div className="rounded-lg bg-white/[0.04] border border-white/[0.08] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-zinc-100">
                    Supported Audio &amp; Audiobook Formats
                  </p>
                  <span className="text-[10px] text-zinc-400 font-mono-tabular">
                    MP3 · M4B · AAC · FLAC · EPUB · DAISY
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {getRuntimeFormatSupportReport().map((fmt) => (
                    <div
                      key={fmt.id}
                      className="rounded-md bg-black/30 border border-white/[0.07] px-2.5 py-2 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-zinc-100">
                          {fmt.label}
                        </span>
                        <span
                          className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded ${
                            fmt.status === 'native' || fmt.status === 'supported'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : fmt.status === 'limited'
                                ? 'bg-amber-400/15 text-amber-300'
                                : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {fmt.status === 'native'
                            ? 'Native'
                            : fmt.status === 'supported'
                              ? 'Built-in'
                              : fmt.status === 'limited'
                                ? 'Browser Codec'
                                : 'Unavailable'}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-snug">{fmt.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-rose-500/[0.06] border border-rose-500/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <p className="text-xs font-semibold text-zinc-100">
                    Clean Up Uploaded Media (Keep Settings)
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Removes {uploadedTracksCount} uploaded audio file{uploadedTracksCount === 1 ? '' : 's'}, playlists, timestamps, and {customWallpapersCount} custom wallpaper{customWallpapersCount === 1 ? '' : 's'}. Keeps EQ, visualizer, colors, dimmer, and Cloak PIN.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {confirmCleanup ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onClearUploadedMedia();
                          setConfirmCleanup(false);
                        }}
                        className="h-8 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold transition-colors"
                      >
                        Confirm Cleanup
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCleanup(false)}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs transition-colors"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadedTracksCount === 0 && customWallpapersCount === 0}
                      onClick={() => setConfirmCleanup(true)}
                      className="h-8 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-40 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clean Up Uploads</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
