import { AlarmTone, ClockSettings } from '../types/music';
import {
  dismissAndroidClockAlarm,
  ensureAndroidMediaPermission,
  isNativeAndroid,
  showAndroidClockNotification,
} from './androidMediaControls';

declare global {
  interface Window {
    billsCaveDesktop?: {
      alarmRing?: () => void;
      alarmStop?: () => void;
    };
  }
}

export function formatClockTime(date: Date, use24Hour: boolean): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: use24Hour ? '2-digit' : 'numeric',
      minute: '2-digit',
      hour12: !use24Hour,
    }).format(date);
  } catch {
    const hrs = date.getHours();
    const mins = date.getMinutes().toString().padStart(2, '0');
    if (use24Hour) {
      return `${hrs.toString().padStart(2, '0')}:${mins}`;
    }
    const suffix = hrs >= 12 ? 'PM' : 'AM';
    const h12 = hrs % 12 || 12;
    return `${h12}:${mins} ${suffix}`;
  }
}

export function formatClockWithSeconds(date: Date, use24Hour: boolean): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: use24Hour ? '2-digit' : 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: !use24Hour,
    }).format(date);
  } catch {
    const base = formatClockTime(date, use24Hour);
    const secs = date.getSeconds().toString().padStart(2, '0');
    return `${base}:${secs}`;
  }
}

export function formatClockDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

export function formatHourMinute(hour: number, minute: number, use24Hour: boolean): string {
  const dummy = new Date();
  dummy.setHours(hour, minute, 0, 0);
  return formatClockTime(dummy, use24Hour);
}

export function getNextReminderSummary(settings: ClockSettings, now: Date): string | null {
  const candidates: Array<{ time: Date; label: string }> = [];

  if (settings.hourlyChimeEnabled) {
    const nextHour = new Date(now);
    nextHour.setHours(now.getHours() + 1, 0, 0, 0);
    candidates.push({ time: nextHour, label: 'Hourly Chime' });
  }

  for (const r of settings.reminders) {
    if (!r.enabled) continue;
    const target = new Date(now);
    target.setHours(r.hour, r.minute, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    candidates.push({ time: target, label: r.label || 'Hour Alarm' });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.time.getTime() - b.time.getTime());
  const next = candidates[0];
  const diffMins = Math.max(1, Math.round((next.time.getTime() - now.getTime()) / 60000));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  const delta = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  return `${next.label} at ${formatClockTime(next.time, settings.use24Hour)} (in ${delta})`;
}

let activeAlarmTimer: number | null = null;
let activeAlarmSafetyTimer: number | null = null;
let activeAlarmCtx: AudioContext | null = null;

function playAlarmBurst(ctx: AudioContext, tone: AlarmTone): void {
  const now = ctx.currentTime;

  if (tone === 'classic') {
    // Authentic crisp 4-beep digital alarm clock burst: bip-bip-bip-bip
    [0, 0.16, 0.32, 0.48].forEach((offset) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1046.5, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.015);
      gain.gain.setValueAtTime(0.14, start + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    });
    return;
  }

  if (tone === 'pulse') {
    // Deep warm double gong alarm pulse
    [0, 0.45].forEach((offset) => {
      const start = now + offset;
      [330, 495].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.24 : 0.12, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.58);
      });
    });
    return;
  }

  // 'chime': Bright ascending bell arpeggio
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
    const start = now + idx * 0.13;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.58);
  });
}

export function playClockChime(tone: AlarmTone = 'chime'): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    playAlarmBurst(ctx, tone);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}

export function stopAlarmLoop(): void {
  if (typeof window !== 'undefined') {
    if (activeAlarmTimer !== null) {
      window.clearInterval(activeAlarmTimer);
      activeAlarmTimer = null;
    }
    if (activeAlarmSafetyTimer !== null) {
      window.clearTimeout(activeAlarmSafetyTimer);
      activeAlarmSafetyTimer = null;
    }
    try {
      window.billsCaveDesktop?.alarmStop?.();
    } catch {
      // ignore desktop bridge errors
    }
  }
  if (activeAlarmCtx) {
    const ctxToClose = activeAlarmCtx;
    activeAlarmCtx = null;
    void ctxToClose.close().catch(() => {});
  }
  if (isNativeAndroid()) {
    void dismissAndroidClockAlarm();
  }
}

export function startAlarmLoop(tone: AlarmTone = 'classic'): void {
  stopAlarmLoop();
  if (typeof window === 'undefined') return;

  try {
    window.billsCaveDesktop?.alarmRing?.();
  } catch {
    // ignore desktop bridge errors
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    activeAlarmCtx = ctx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    playAlarmBurst(ctx, tone);
    const intervalMs = tone === 'classic' ? 1200 : 1600;
    activeAlarmTimer = window.setInterval(() => {
      if (activeAlarmCtx && activeAlarmCtx.state === 'suspended') {
        void activeAlarmCtx.resume().catch(() => {});
      }
      if (activeAlarmCtx) {
        playAlarmBurst(activeAlarmCtx, tone);
      }
    }, intervalMs);

    // Safety cutoff after 5 minutes if completely unattended
    activeAlarmSafetyTimer = window.setTimeout(() => {
      stopAlarmLoop();
    }, 5 * 60 * 1000);
  } catch {
    // ignore Web Audio errors
  }
}

export type CrossPlatformPermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export function getWebNotificationStatus(): CrossPlatformPermissionStatus {
  if (typeof window === 'undefined') return 'unsupported';
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestCrossPlatformNotificationPermission(): Promise<CrossPlatformPermissionStatus> {
  if (isNativeAndroid()) {
    const granted = await ensureAndroidMediaPermission();
    return granted ? 'granted' : 'denied';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function dispatchClockReminderNotification(options: {
  id: string;
  title: string;
  body: string;
  systemNotify: boolean;
  playSound: boolean;
  kind?: 'hourly' | 'alarm';
  alarmTone?: AlarmTone;
}): Promise<void> {
  const isFullAlarm = (options.kind ?? 'alarm') === 'alarm';

  if (options.playSound) {
    if (isFullAlarm) {
      startAlarmLoop(options.alarmTone ?? 'classic');
    } else {
      playClockChime('chime');
    }
  } else if (isFullAlarm && typeof window !== 'undefined') {
    try {
      window.billsCaveDesktop?.alarmRing?.();
    } catch {
      // ignore desktop bridge errors
    }
  }

  if (!options.systemNotify) return;

  if (isNativeAndroid()) {
    await showAndroidClockNotification({
      id: options.id,
      title: options.title,
      body: options.body,
      isAlarm: isFullAlarm,
    });
    return;
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      try {
        new Notification(options.title, {
          body: options.body,
          icon: '/pwa-192x192.png',
          tag: `bills-cave-clock-${options.id}`,
          requireInteraction: isFullAlarm,
        });
      } catch {
        // fallback handled by in-app alarm screen
      }
    }
  }
}
