import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  Clock,
  Headphones,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { Playlist, Track, TrackListeningStat } from '../types/music';
import {
  formatDuration,
  formatInstalledDate,
  formatInstalledDateTime,
  formatSpentTime,
} from '../utils/audioEngine';
import {
  getLocalDateKey,
  getSavedTrackPosition,
  getTrackListeningStat,
} from '../utils/playbackStorage';

interface StatsWindowProps {
  tracks: Track[];
  playlists: Playlist[];
  currentTrackId: string | null;
  currentTime: number;
  isPlaying: boolean;
  savedPositions: Record<string, number>;
  listeningStats: Record<string, TrackListeningStat>;
  searchQuery: string;
  onPlayTrackDirect: (trackId: string) => void;
  onPlayTrackList: (trackIds: string[]) => void;
  onInspectArtwork: (track: Track) => void;
  onResetTrackStat: (trackId: string) => void;
  onResetAllStats: () => void;
  onTriggerAddAudio: () => void;
}

type StatsSortKey = 'spent' | 'installed-desc' | 'installed-asc' | 'progress' | 'title';

export const StatsWindow: React.FC<StatsWindowProps> = ({
  tracks,
  playlists,
  currentTrackId,
  currentTime,
  isPlaying,
  savedPositions,
  listeningStats,
  searchQuery,
  onPlayTrackDirect,
  onPlayTrackList,
  onInspectArtwork,
  onResetTrackStat,
  onResetAllStats,
  onTriggerAddAudio,
}) => {
  const [sortBy, setSortBy] = useState<StatsSortKey>('spent');
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const todayKey = getLocalDateKey();
  const query = searchQuery.trim().toLowerCase();

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) {
      map.set(t.id, t);
    }
    return map;
  }, [tracks]);

  const enrichedTracks = useMemo(() => {
    return tracks.map((track) => {
      const stat = getTrackListeningStat(listeningStats, track);
      const positionSec =
        track.id === currentTrackId
          ? currentTime
          : getSavedTrackPosition(savedPositions, track);
      const duration = Math.max(0, track.duration || 0);
      const progressPct =
        duration > 0 ? Math.min(100, Math.max(0, Math.round((positionSec / duration) * 100))) : 0;
      const remainingSec = duration > 0 ? Math.max(0, duration - positionSec) : 0;
      const todaySpentSec = stat.dailySeconds?.[todayKey] ?? 0;

      return {
        track,
        stat,
        positionSec,
        duration,
        progressPct,
        remainingSec,
        todaySpentSec,
      };
    });
  }, [tracks, listeningStats, currentTrackId, currentTime, savedPositions, todayKey]);

  const summary = useMemo(() => {
    let totalSpentSec = 0;
    let totalTodaySec = 0;
    let totalLibraryDurationSec = 0;
    let totalRemainingSec = 0;
    let activeCount = 0;

    for (const item of enrichedTracks) {
      totalSpentSec += item.stat.secondsSpent;
      totalTodaySec += item.todaySpentSec;
      totalLibraryDurationSec += item.duration;
      totalRemainingSec += item.remainingSec;
      if (item.stat.secondsSpent > 0 || item.positionSec > 0) {
        activeCount += 1;
      }
    }

    return {
      totalSpentSec,
      totalTodaySec,
      totalLibraryDurationSec,
      totalRemainingSec,
      activeCount,
    };
  }, [enrichedTracks]);

  const playlistStats = useMemo(() => {
    return playlists
      .map((pl) => {
        const plTracks = pl.trackIds
          .map((id) => trackMap.get(id))
          .filter((t): t is Track => Boolean(t));
        if (plTracks.length === 0) return null;

        let spentSec = 0;
        let totalDuration = 0;
        let positionSum = 0;
        let earliestInstalled = Number.POSITIVE_INFINITY;
        let latestListened = 0;

        for (const t of plTracks) {
          const stat = getTrackListeningStat(listeningStats, t);
          spentSec += stat.secondsSpent;
          totalDuration += Math.max(0, t.duration || 0);
          const pos =
            t.id === currentTrackId ? currentTime : getSavedTrackPosition(savedPositions, t);
          positionSum += Math.min(Math.max(0, pos), Math.max(0, t.duration || pos));
          if (t.addedAt > 0 && t.addedAt < earliestInstalled) {
            earliestInstalled = t.addedAt;
          }
          if (stat.lastListenedAt > latestListened) {
            latestListened = stat.lastListenedAt;
          }
        }

        const pct =
          totalDuration > 0
            ? Math.min(100, Math.max(0, Math.round((positionSum / totalDuration) * 100)))
            : 0;
        const remaining = Math.max(0, totalDuration - positionSum);
        const artTrack = plTracks.find((t) => t.hasOriginalArt) ?? plTracks[0];

        return {
          playlist: pl,
          tracks: plTracks,
          artTrack,
          spentSec,
          totalDuration,
          positionSum,
          remaining,
          pct,
          installedAt: Number.isFinite(earliestInstalled) ? earliestInstalled : 0,
          latestListened,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .filter(
        (item) =>
          !query ||
          item.playlist.name.toLowerCase().includes(query) ||
          item.tracks.some(
            (t) =>
              t.title.toLowerCase().includes(query) ||
              t.artist.toLowerCase().includes(query) ||
              t.album.toLowerCase().includes(query)
          )
      )
      .sort((a, b) => b.spentSec - a.spentSec || b.installedAt - a.installedAt);
  }, [playlists, trackMap, listeningStats, currentTrackId, currentTime, savedPositions, query]);

  const sortedItems = useMemo(() => {
    const filtered = query
      ? enrichedTracks.filter(
          ({ track }) =>
            track.title.toLowerCase().includes(query) ||
            track.artist.toLowerCase().includes(query) ||
            track.album.toLowerCase().includes(query)
        )
      : enrichedTracks;

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'spent':
          return (
            b.stat.secondsSpent - a.stat.secondsSpent ||
            b.positionSec - a.positionSec ||
            b.track.addedAt - a.track.addedAt
          );
        case 'installed-desc':
          return b.track.addedAt - a.track.addedAt;
        case 'installed-asc':
          return a.track.addedAt - b.track.addedAt;
        case 'progress':
          return b.progressPct - a.progressPct || b.stat.secondsSpent - a.stat.secondsSpent;
        case 'title':
          return a.track.title.localeCompare(b.track.title, undefined, { numeric: true });
      }
    });
  }, [enrichedTracks, query, sortBy]);

  if (tracks.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-11 h-11 rounded-xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center text-amber-400 mb-3">
          <BarChart3 className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-zinc-100">No audiobook stats yet</p>
        <p className="text-xs text-zinc-400 mt-1 max-w-xs">
          Import your audiobooks or music to see total listening time, progress, and installation dates.
        </p>
        <button
          type="button"
          onClick={onTriggerAddAudio}
          className="mt-3.5 h-8 px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Audio &amp; Audiobooks</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Controls Bar */}
      <div className="px-3.5 py-2 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-white/[0.02]">
        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
          <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
          <span>Listening stats &amp; installation dates</span>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Sort audiobook stats"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as StatsSortKey)}
            className="h-7 px-2 rounded-md bg-white/[0.06] border border-white/10 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400"
          >
            <option value="spent" className="bg-zinc-900">Most Time Spent</option>
            <option value="installed-desc" className="bg-zinc-900">Newest Installed</option>
            <option value="installed-asc" className="bg-zinc-900">Oldest Installed</option>
            <option value="progress" className="bg-zinc-900">Most Progress</option>
            <option value="title" className="bg-zinc-900">Title A–Z</option>
          </select>

          {confirmResetAll ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onResetAllStats();
                  setConfirmResetAll(false);
                }}
                className="h-7 px-2 rounded-md bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-semibold transition-colors"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                className="h-7 px-2 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-zinc-200 text-[11px] transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={summary.totalSpentSec <= 0}
              onClick={() => setConfirmResetAll(true)}
              className="h-7 px-2 rounded-md bg-white/[0.05] hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-35 text-[11px] text-zinc-300 flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Stats</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Stats Body */}
      <div className="flex-1 min-h-0 overflow-y-auto cave-scroll p-3 space-y-4">
        {/* Summary Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400">
              <Clock className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Total Spent</span>
            </div>
            <p className="font-mono-tabular text-base font-semibold text-amber-300 mt-1">
              {formatSpentTime(summary.totalSpentSec)}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">
              Across {summary.activeCount} started item{summary.activeCount === 1 ? '' : 's'}
            </p>
          </div>

          <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400">
              <Headphones className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Today</span>
            </div>
            <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-1">
              {formatSpentTime(summary.totalTodaySec)}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">
              {isPlaying ? 'Tracking live now' : 'Active listening today'}
            </p>
          </div>

          <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400">
              <BookOpen className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Library Size</span>
            </div>
            <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-1">
              {tracks.length} {tracks.length === 1 ? 'item' : 'items'}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">
              {playlists.length} audiobook {playlists.length === 1 ? 'playlist' : 'playlists'}
            </p>
          </div>

          <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-400">
              <Calendar className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Remaining</span>
            </div>
            <p className="font-mono-tabular text-base font-semibold text-zinc-100 mt-1">
              {formatSpentTime(summary.totalRemainingSec)}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">
              of {formatSpentTime(summary.totalLibraryDurationSec)} total
            </p>
          </div>
        </div>

        {/* Audiobook Series / Playlists Stats */}
        {playlistStats.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xs font-semibold text-zinc-200">
                Audiobook Series &amp; Playlists
              </h3>
              <span className="text-[10px] text-zinc-400 font-mono-tabular">
                {playlistStats.length} {playlistStats.length === 1 ? 'group' : 'groups'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {playlistStats.map((item) => (
                <div
                  key={item.playlist.id}
                  className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onInspectArtwork(item.artTrack)}
                        title={`View artwork for ${item.playlist.name}`}
                        className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 hover:border-amber-400/70 shrink-0 transition-colors"
                      >
                        <img
                          src={item.artTrack.artwork}
                          alt={item.playlist.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {item.playlist.name}
                        </p>
                        <p
                          className="text-[10px] text-zinc-400 truncate flex items-center gap-1 mt-0.5"
                          title={`Installed ${formatInstalledDateTime(item.installedAt)}`}
                        >
                          <Calendar className="w-2.5 h-2.5 text-amber-400/80 shrink-0" />
                          <span>Installed {formatInstalledDate(item.installedAt)}</span>
                          <span>·</span>
                          <span>
                            {item.tracks.length} {item.tracks.length === 1 ? 'part' : 'parts'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onPlayTrackList(item.tracks.map((t) => t.id))}
                      className="h-7 px-2.5 rounded-md bg-white/[0.07] hover:bg-amber-400 hover:text-zinc-950 text-[11px] font-medium text-zinc-200 flex items-center gap-1 transition-colors shrink-0"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play</span>
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className="text-amber-300 font-semibold">
                        {formatSpentTime(item.spentSec)} spent
                      </span>
                      <span className="text-zinc-400">
                        {item.pct}% · {formatSpentTime(item.remaining)} left
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${item.pct}%`,
                          backgroundColor: 'var(--cave-accent, #f59e0b)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Per-Audiobook / Track Detailed List */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-xs font-semibold text-zinc-200">
              Individual Audiobooks &amp; Tracks
            </h3>
            <span className="text-[10px] text-zinc-400 font-mono-tabular">
              {sortedItems.length} {sortedItems.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          {sortedItems.length === 0 ? (
            <p className="py-4 text-center text-xs text-zinc-400">
              No audiobooks match &ldquo;{searchQuery}&rdquo;.
            </p>
          ) : (
            <div className="space-y-1.5">
              {sortedItems.map(({ track, stat, positionSec, duration, progressPct, remainingSec }) => {
                const isCurrent = track.id === currentTrackId;
                return (
                  <div
                    key={track.id}
                    className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                      isCurrent
                        ? 'bg-amber-400/[0.09] border-amber-400/35'
                        : 'bg-white/[0.03] border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onInspectArtwork(track)}
                          title="View original cover art"
                          className="w-10 h-10 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 hover:border-amber-400 shrink-0 transition-colors"
                        >
                          <img
                            src={track.artwork}
                            alt={track.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs font-semibold truncate ${
                              isCurrent ? 'text-amber-300' : 'text-zinc-100'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {track.artist} · {track.album}
                          </p>
                          <p
                            className="text-[10px] text-zinc-400/90 flex items-center gap-1 mt-0.5"
                            title={`Installed on ${formatInstalledDateTime(track.addedAt)}`}
                          >
                            <Calendar className="w-2.5 h-2.5 text-amber-400/80 shrink-0" />
                            <span>Installed {formatInstalledDate(track.addedAt)}</span>
                            {stat.lastListenedAt > 0 && (
                              <>
                                <span>·</span>
                                <span>Last played {formatInstalledDate(stat.lastListenedAt)}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right mr-1">
                          <p className="font-mono-tabular text-xs font-semibold text-amber-300">
                            {formatSpentTime(stat.secondsSpent)}
                          </p>
                          <p className="text-[10px] text-zinc-400 font-mono-tabular">
                            {stat.sessions} {stat.sessions === 1 ? 'session' : 'sessions'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onPlayTrackDirect(track.id)}
                          aria-label={`Play ${track.title}`}
                          title="Play"
                          className="w-7 h-7 rounded-md bg-white/[0.08] hover:bg-amber-400 hover:text-zinc-950 text-zinc-200 flex items-center justify-center transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </button>

                        {stat.secondsSpent > 0 && (
                          <button
                            type="button"
                            onClick={() => onResetTrackStat(track.id)}
                            aria-label={`Reset stats for ${track.title}`}
                            title="Reset time spent for this audiobook"
                            className="w-7 h-7 rounded-md text-zinc-500 hover:text-rose-300 hover:bg-white/[0.08] flex items-center justify-center transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-400">
                        <span>
                          Bookmark: {formatDuration(positionSec)} / {formatDuration(duration)} ({progressPct}%)
                        </span>
                        <span>
                          {duration > 0 ? `${formatSpentTime(remainingSec)} left` : 'Unknown length'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${progressPct}%`,
                            backgroundColor: 'var(--cave-accent, #f59e0b)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
