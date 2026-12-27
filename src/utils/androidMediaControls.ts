import { ClockSettings } from '../types/music';

export type AndroidMediaAction =
  | 'play'
  | 'pause'
  | 'stop'
  | 'next'
  | 'prev'
  | 'rewind'
  | 'forward'
  | 'seek';

export interface AndroidMediaActionEvent {
  action: AndroidMediaAction;
  seekSeconds?: number;
}

export interface AndroidMediaNotificationPayload {
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  durationSec: number;
  positionSec: number;
  isPlaying: boolean;
}

interface CaveMediaPluginInterface {
  updateState(options: {
    title: string;
    artist: string;
    album: string;
    artworkDataUrl: string;
    durationSec: number;
    positionSec: number;
    isPlaying: boolean;
  }): Promise<void>;
  stopNotification(): Promise<void>;
  ensurePermission(): Promise<{ granted: boolean }>;
  showClockReminder?: (options: {
    id: string;
    title: string;
    body: string;
    isAlarm?: boolean;
  }) => Promise<void>;
  dismissClockAlarm?: () => Promise<void>;
  syncClockAlarms?: (options: {
    alarmsJson: string;
  }) => Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: AndroidMediaActionEvent) => void
  ): Promise<{ remove: () => Promise<void> }> | { remove: () => void };
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    CaveMediaControls?: CaveMediaPluginInterface;
  };
}

function getCapacitor(): CapacitorGlobal | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

function getPlugin(): CaveMediaPluginInterface | undefined {
  return getCapacitor()?.Plugins?.CaveMediaControls;
}

export function isNativeAndroid(): boolean {
  const cap = getCapacitor();
  if (!cap) return false;
  if (typeof cap.getPlatform === 'function') {
    return cap.getPlatform() === 'android';
  }
  return Boolean(getPlugin());
}

const artworkCache = new Map<string, string>();

async function toCompactArtworkDataUrl(src: string): Promise<string> {
  if (!src) return '';
  const cached = artworkCache.get(src);
  if (cached !== undefined) return cached;

  try {
    let resolvedUrl = src;
    if (!src.startsWith('blob:') && !src.startsWith('data:') && !src.startsWith('http')) {
      resolvedUrl = `${window.location.origin}${src.startsWith('/') ? '' : '/'}${src}`;
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Image load failed'));
      image.src = resolvedUrl;
    });

    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);

    if (artworkCache.size > 30) {
      artworkCache.clear();
    }
    artworkCache.set(src, dataUrl);
    return dataUrl;
  } catch {
    return '';
  }
}

export async function ensureAndroidMediaPermission(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.ensurePermission !== 'function') return false;
  try {
    const res = await plugin.ensurePermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function syncAndroidMediaNotification(
  payload: AndroidMediaNotificationPayload
): Promise<void> {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.updateState !== 'function') return;
  try {
    const artworkDataUrl = await toCompactArtworkDataUrl(payload.artworkUrl);
    await plugin.updateState({
      title: payload.title || "Bill's Cave",
      artist: payload.artist || 'Local Audio',
      album: payload.album || "Bill's Library",
      artworkDataUrl,
      durationSec: Math.max(0, Math.round(payload.durationSec)),
      positionSec: Math.max(0, payload.positionSec),
      isPlaying: payload.isPlaying,
    });
  } catch {
    // ignore bridge errors outside native Android runtime
  }
}

export async function stopAndroidMediaNotification(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.stopNotification !== 'function') return;
  try {
    await plugin.stopNotification();
  } catch {
    // ignore bridge errors
  }
}

export function subscribeAndroidMediaActions(
  handler: (event: AndroidMediaActionEvent) => void
): () => void {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.addListener !== 'function') {
    return () => {};
  }

  let handle: { remove: () => Promise<void> | void } | null = null;
  let disposed = false;

  try {
    const maybePromise = plugin.addListener('mediaAction', (evt) => {
      if (!disposed && evt?.action) {
        handler(evt);
      }
    });
    if (maybePromise && typeof (maybePromise as Promise<{ remove: () => Promise<void> }>).then === 'function') {
      void (maybePromise as Promise<{ remove: () => Promise<void> }>).then((h) => {
        if (disposed) {
          void h.remove();
        } else {
          handle = h;
        }
      });
    } else {
      handle = maybePromise as { remove: () => void };
    }
  } catch {
    // ignore listener failures
  }

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove();
    }
  };
}

export async function showAndroidClockNotification(payload: {
  id: string;
  title: string;
  body: string;
  isAlarm?: boolean;
}): Promise<void> {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.showClockReminder !== 'function') return;
  try {
    await plugin.showClockReminder({
      id: payload.id || 'clock-alarm',
      title: payload.title || "Bill's Cave Alarm",
      body: payload.body || 'Scheduled hour alarm',
      isAlarm: payload.isAlarm !== false,
    });
  } catch {
    // ignore bridge errors
  }
}

export async function dismissAndroidClockAlarm(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.dismissClockAlarm !== 'function') return;
  try {
    await plugin.dismissClockAlarm();
  } catch {
    // ignore bridge errors
  }
}

export async function syncAndroidClockAlarms(settings: ClockSettings): Promise<void> {
  const plugin = getPlugin();
  if (!plugin || typeof plugin.syncClockAlarms !== 'function') return;
  try {
    const alarms: Array<{
      requestCode: number;
      triggerAtMs: number;
      title: string;
      body: string;
    }> = [];

    const now = new Date();
    if (settings.systemNotificationEnabled && settings.hourlyChimeEnabled) {
      const nextHour = new Date(now);
      nextHour.setHours(now.getHours() + 1, 0, 0, 0);
      const label = nextHour.toLocaleTimeString([], {
        hour: settings.use24Hour ? '2-digit' : 'numeric',
        minute: '2-digit',
        hour12: !settings.use24Hour,
      });
      alarms.push({
        requestCode: 7100,
        triggerAtMs: nextHour.getTime(),
        title: `Bill's Cave — ${label}`,
        body: 'Hourly clock reminder',
      });
    }

    if (settings.systemNotificationEnabled) {
      settings.reminders.forEach((rem, idx) => {
        if (!rem.enabled) return;
        const next = new Date(now);
        next.setHours(rem.hour, rem.minute, 0, 0);
        if (next.getTime() <= now.getTime()) {
          next.setDate(next.getDate() + 1);
        }
        const timeStr = next.toLocaleTimeString([], {
          hour: settings.use24Hour ? '2-digit' : 'numeric',
          minute: '2-digit',
          hour12: !settings.use24Hour,
        });
        alarms.push({
          requestCode: 7200 + (idx % 50),
          triggerAtMs: next.getTime(),
          title: `Bill's Cave — ${timeStr}`,
          body: rem.label || 'Scheduled hour reminder',
        });
      });
    }

    await plugin.syncClockAlarms({
      alarmsJson: JSON.stringify(alarms),
    });
  } catch {
    // ignore bridge errors
  }
}

