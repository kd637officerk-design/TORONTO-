import { Track } from '../types/music';

const EQ_BAND_FREQS = [60, 230, 910, 3600, 14000];

class CaveAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private analyser: AnalyserNode | null = null;

  private htmlAudio: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;

  private bgAudio: HTMLAudioElement | null = null;
  private bgTrack: Track | null = null;
  private bgPlaying = false;
  private bgVolume = 0.28;
  private bgLoop = true;

  private activeTrack: Track | null = null;
  private isPlaying = false;
  private currentTime = 0;
  private pendingSeekSeconds: number | null = null;
  private volume = 0.78;
  private playbackRate = 1.0;
  private caveReverb = false;
  private eqBands: [number, number, number, number, number] = [0, 0, 0, 0, 0];

  private speechTimerId: number | null = null;
  private speechTickLastMs = 0;
  private speechUtteranceToken = 0;
  private speechActiveSectionIdx = -1;

  private onTimeUpdateCb: ((time: number) => void) | null = null;
  private onEndedCb: (() => void) | null = null;
  private onDurationCb: ((trackId: string, duration: number) => void) | null = null;
  private onBgEndedCb: (() => void) | null = null;

  public setCallbacks(
    onTimeUpdate: (time: number) => void,
    onEnded: () => void,
    onDuration?: (trackId: string, duration: number) => void
  ) {
    this.onTimeUpdateCb = onTimeUpdate;
    this.onEndedCb = onEnded;
    this.onDurationCb = onDuration ?? null;
  }

  private ensureContext() {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;

      this.eqFilters = EQ_BAND_FREQS.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.type =
          idx === 0 ? 'lowshelf' : idx === EQ_BAND_FREQS.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = this.eqBands[idx];
        return filter;
      });

      for (let i = 0; i < this.eqFilters.length - 1; i++) {
        this.eqFilters[i].connect(this.eqFilters[i + 1]);
      }

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = this.caveReverb ? 0.72 : 1.0;

      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = this.caveReverb ? 0.42 : 0.0;

      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = this.createCaveImpulse(2.6, 3.0);

      const lastEq = this.eqFilters[this.eqFilters.length - 1];
      lastEq.connect(this.dryGain);
      lastEq.connect(this.convolver);
      this.convolver.connect(this.wetGain);

      this.dryGain.connect(this.masterGain);
      this.wetGain.connect(this.masterGain);

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createCaveImpulse(duration: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.55;
      }
    }
    return impulse;
  }

  private ensureHtmlAudio() {
    if (!this.htmlAudio) {
      this.htmlAudio = new Audio();
      this.htmlAudio.crossOrigin = 'anonymous';
      this.htmlAudio.preload = 'metadata';

      this.htmlAudio.addEventListener('loadedmetadata', () => {
        if (!this.htmlAudio) return;
        this.htmlAudio.playbackRate = this.playbackRate;
        const realDuration =
          Number.isFinite(this.htmlAudio.duration) && this.htmlAudio.duration > 0
            ? Math.round(this.htmlAudio.duration)
            : null;
        if (realDuration && this.activeTrack) {
          this.onDurationCb?.(this.activeTrack.id, realDuration);
        }
        if (this.pendingSeekSeconds !== null) {
          const maxDur = realDuration ?? this.activeTrack?.duration ?? this.pendingSeekSeconds;
          const clamped = Math.max(0, Math.min(this.pendingSeekSeconds, maxDur));
          this.htmlAudio.currentTime = clamped;
          this.currentTime = clamped;
          this.onTimeUpdateCb?.(clamped);
          if (Math.abs(this.htmlAudio.currentTime - clamped) <= 1.5 && this.htmlAudio.readyState >= 3) {
            this.pendingSeekSeconds = null;
          } else {
            this.pendingSeekSeconds = clamped;
          }
        }
      });

      this.htmlAudio.addEventListener('canplay', () => {
        if (!this.htmlAudio || this.pendingSeekSeconds === null) return;
        this.htmlAudio.playbackRate = this.playbackRate;
        const realDuration =
          Number.isFinite(this.htmlAudio.duration) && this.htmlAudio.duration > 0
            ? Math.round(this.htmlAudio.duration)
            : null;
        const maxDur = realDuration ?? this.activeTrack?.duration ?? this.pendingSeekSeconds;
        const clamped = Math.max(0, Math.min(this.pendingSeekSeconds, maxDur));
        this.pendingSeekSeconds = null;
        if (Math.abs(this.htmlAudio.currentTime - clamped) > 1.0) {
          this.htmlAudio.currentTime = clamped;
        }
        this.currentTime = clamped;
        this.onTimeUpdateCb?.(clamped);
      });

      this.htmlAudio.addEventListener('timeupdate', () => {
        if (!this.htmlAudio || this.pendingSeekSeconds !== null) return;
        this.currentTime = this.htmlAudio.currentTime;
        this.onTimeUpdateCb?.(this.currentTime);
      });

      this.htmlAudio.addEventListener('ended', () => {
        this.isPlaying = false;
        this.currentTime = 0;
        this.onEndedCb?.();
      });
    }

    if (!this.mediaSource && this.ctx) {
      this.mediaSource = this.ctx.createMediaElementSource(this.htmlAudio);
      this.mediaSource.connect(this.eqFilters[0]);
    }
  }

  private stopSpeechDriver() {
    this.speechUtteranceToken += 1;
    this.speechActiveSectionIdx = -1;
    if (this.speechTimerId !== null) {
      window.clearInterval(this.speechTimerId);
      this.speechTimerId = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech cancel errors
      }
    }
  }

  private isSpeechTrack(track: Track | null): boolean {
    return Boolean(track && track.playbackMode === 'speech');
  }

  private startSpeechFrom(track: Track, startSec: number) {
    this.stopSpeechDriver();
    const token = this.speechUtteranceToken;
    const sections = track.bookSections ?? [];
    const totalDur = Math.max(1, track.duration || 1);
    const hasSpeechApi =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';

    let startIdx = sections.findIndex((sec, i) => {
      const sStart = sec.startTime ?? (i / Math.max(1, sections.length)) * totalDur;
      const sEnd = sec.endTime ?? ((i + 1) / Math.max(1, sections.length)) * totalDur;
      return startSec >= sStart && startSec < sEnd;
    });
    if (startIdx < 0) startIdx = 0;

    this.speechActiveSectionIdx = startIdx;
    this.speechTickLastMs = Date.now();

    const speakSection = (secIdx: number) => {
      if (token !== this.speechUtteranceToken || !this.isPlaying) return;
      if (secIdx >= sections.length) {
        this.isPlaying = false;
        this.currentTime = 0;
        this.stopSpeechDriver();
        this.onEndedCb?.();
        return;
      }

      this.speechActiveSectionIdx = secIdx;
      const sec = sections[secIdx];
      const secStart = sec.startTime ?? (secIdx / Math.max(1, sections.length)) * totalDur;
      const secEnd = sec.endTime ?? ((secIdx + 1) / Math.max(1, sections.length)) * totalDur;

      if (secIdx > startIdx && secStart > this.currentTime) {
        this.currentTime = secStart;
        this.onTimeUpdateCb?.(this.currentTime);
      }

      if (!hasSpeechApi) return;

      // Split into short chunks (~220 chars) so browser SpeechSynthesis never cuts off mid-chapter
      const sentences = sec.text.match(/[^.!?\n]+[.!?\n]*/g) ?? [sec.text];
      const chunks: string[] = [];
      let buffer = '';
      for (const s of sentences) {
        if ((buffer + ' ' + s).length > 220 && buffer) {
          chunks.push(buffer.trim());
          buffer = s;
        } else {
          buffer = `${buffer} ${s}`;
        }
      }
      if (buffer.trim()) chunks.push(buffer.trim());
      if (chunks.length === 0) {
        speakSection(secIdx + 1);
        return;
      }

      const secDur = Math.max(1, secEnd - secStart);
      const offsetRatio =
        secIdx === startIdx ? Math.max(0, Math.min(0.95, (startSec - secStart) / secDur)) : 0;
      const startChunkIdx = Math.min(
        chunks.length - 1,
        Math.floor(offsetRatio * chunks.length)
      );

      const speakChunk = (chunkIdx: number) => {
        if (token !== this.speechUtteranceToken || !this.isPlaying) return;
        if (chunkIdx >= chunks.length) {
          speakSection(secIdx + 1);
          return;
        }
        const utterance = new SpeechSynthesisUtterance(chunks[chunkIdx]);
        utterance.rate = Math.max(0.5, Math.min(2.5, this.playbackRate));
        utterance.volume = this.volume;
        utterance.onend = () => {
          if (token !== this.speechUtteranceToken || !this.isPlaying) return;
          const progressInSection = (chunkIdx + 1) / chunks.length;
          this.currentTime = Math.min(totalDur, secStart + secDur * progressInSection);
          this.onTimeUpdateCb?.(this.currentTime);
          speakChunk(chunkIdx + 1);
        };
        utterance.onerror = () => {
          // Keep timer progress running cleanly even if TTS voice isn't installed
        };
        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          // ignore speech errors
        }
      };

      speakChunk(startChunkIdx);
    };

    // Advance timer smoothly while reading aloud
    this.speechTimerId = window.setInterval(() => {
      if (!this.isPlaying || !this.activeTrack || token !== this.speechUtteranceToken) return;
      const now = Date.now();
      const dt = ((now - this.speechTickLastMs) / 1000) * this.playbackRate;
      this.speechTickLastMs = now;
      if (dt <= 0) return;

      const curIdx = Math.max(0, this.speechActiveSectionIdx);
      const curSec = sections[curIdx];
      const curSecEnd = curSec?.endTime ?? totalDur;

      // Do not overshoot the end of a spoken section before TTS finishes it (unless TTS unavailable)
      const nextTime = this.currentTime + dt;
      this.currentTime = hasSpeechApi
        ? Math.min(nextTime, Math.max(this.currentTime, curSecEnd - 0.25))
        : Math.min(nextTime, totalDur);
      this.onTimeUpdateCb?.(this.currentTime);

      if (!hasSpeechApi && this.currentTime >= totalDur - 0.1) {
        this.isPlaying = false;
        this.currentTime = 0;
        this.stopSpeechDriver();
        this.onEndedCb?.();
      }
    }, 300);

    if (sections.length > 0) {
      speakSection(startIdx);
    }
  }

  public async loadTrack(track: Track, startSeconds = 0, autoplay = false) {
    this.stopSpeechDriver();
    if (this.isSpeechTrack(track)) {
      if (this.htmlAudio) {
        this.htmlAudio.pause();
      }
      this.activeTrack = track;
      const clamped = Math.max(0, Math.min(startSeconds, Math.max(1, track.duration || 1)));
      this.currentTime = clamped;
      this.isPlaying = autoplay;
      this.onTimeUpdateCb?.(clamped);
      if (autoplay) {
        this.startSpeechFrom(track, clamped);
      }
      return;
    }

    if (!track.audioUrl) return;
    if (autoplay) {
      this.ensureContext();
    }
    this.ensureHtmlAudio();
    if (!this.htmlAudio) return;

    this.htmlAudio.pause();
    this.activeTrack = track;
    const clamped = Math.max(0, Math.min(startSeconds, Math.max(0, track.duration || startSeconds)));
    this.currentTime = clamped;
    this.isPlaying = autoplay;
    this.htmlAudio.playbackRate = this.playbackRate;

    const sameSrc = this.htmlAudio.src === track.audioUrl;
    if (!sameSrc) {
      this.pendingSeekSeconds = clamped;
      this.htmlAudio.src = track.audioUrl;
      this.htmlAudio.load();
    } else if (this.htmlAudio.readyState >= 1) {
      this.pendingSeekSeconds = null;
      this.htmlAudio.currentTime = clamped;
    } else {
      this.pendingSeekSeconds = clamped;
    }

    this.onTimeUpdateCb?.(clamped);

    if (autoplay) {
      try {
        await this.htmlAudio.play();
      } catch {
        this.isPlaying = false;
      }
    }
  }

  public async playTrack(track: Track, startSeconds = 0) {
    await this.loadTrack(track, startSeconds, true);
  }

  public pause() {
    this.isPlaying = false;
    if (this.isSpeechTrack(this.activeTrack)) {
      this.stopSpeechDriver();
      return;
    }
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      if (this.pendingSeekSeconds === null && Number.isFinite(this.htmlAudio.currentTime)) {
        this.currentTime = this.htmlAudio.currentTime;
      }
    }
  }

  public stop() {
    this.isPlaying = false;
    this.currentTime = 0;
    this.pendingSeekSeconds = null;
    this.stopSpeechDriver();
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      if (this.htmlAudio.readyState >= 1) {
        this.htmlAudio.currentTime = 0;
      }
    }
    this.onTimeUpdateCb?.(0);
  }

  public async resume() {
    if (!this.activeTrack) return;
    if (this.isSpeechTrack(this.activeTrack)) {
      this.isPlaying = true;
      this.startSpeechFrom(this.activeTrack, this.currentTime);
      return;
    }
    if (!this.activeTrack.audioUrl) return;
    this.ensureContext();
    this.ensureHtmlAudio();
    if (!this.htmlAudio) return;

    if (this.htmlAudio.src !== this.activeTrack.audioUrl) {
      await this.loadTrack(this.activeTrack, this.currentTime, true);
      return;
    }

    this.htmlAudio.playbackRate = this.playbackRate;
    this.isPlaying = true;
    try {
      await this.htmlAudio.play();
    } catch {
      this.isPlaying = false;
    }
  }

  public seek(seconds: number) {
    if (!this.activeTrack) return;
    const maxDur =
      !this.isSpeechTrack(this.activeTrack) &&
      this.htmlAudio &&
      Number.isFinite(this.htmlAudio.duration) &&
      this.htmlAudio.duration > 0
        ? this.htmlAudio.duration
        : this.activeTrack.duration;
    const clamped = Math.max(0, Math.min(seconds, maxDur));
    this.currentTime = clamped;
    this.onTimeUpdateCb?.(clamped);

    if (this.isSpeechTrack(this.activeTrack)) {
      if (this.isPlaying) {
        this.startSpeechFrom(this.activeTrack, clamped);
      }
      return;
    }

    if (this.htmlAudio) {
      if (this.htmlAudio.readyState >= 1) {
        this.pendingSeekSeconds = null;
        this.htmlAudio.currentTime = clamped;
      } else {
        this.pendingSeekSeconds = clamped;
      }
    }
  }

  public getCurrentTime(): number {
    if (this.isSpeechTrack(this.activeTrack)) {
      return this.currentTime;
    }
    if (
      this.htmlAudio &&
      this.pendingSeekSeconds === null &&
      Number.isFinite(this.htmlAudio.currentTime) &&
      this.activeTrack
    ) {
      return this.htmlAudio.currentTime;
    }
    return this.currentTime;
  }

  public setPlaybackRate(rate: number) {
    const safeRate = Math.max(0.5, Math.min(2.5, rate));
    this.playbackRate = safeRate;
    if (this.htmlAudio) {
      this.htmlAudio.playbackRate = safeRate;
    }
    if (this.isSpeechTrack(this.activeTrack) && this.isPlaying) {
      this.startSpeechFrom(this.activeTrack!, this.currentTime);
    }
  }

  public setVolume(val: number) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.volume;
    }
  }

  public setEqBands(bands: [number, number, number, number, number]) {
    this.eqBands = bands;
    if (this.eqFilters.length && this.ctx) {
      bands.forEach((db, idx) => {
        this.eqFilters[idx].gain.setTargetAtTime(db, this.ctx!.currentTime, 0.05);
      });
    }
  }

  public setCaveReverb(enabled: boolean) {
    this.caveReverb = enabled;
    if (this.dryGain && this.wetGain && this.ctx) {
      this.dryGain.gain.setTargetAtTime(enabled ? 0.72 : 1.0, this.ctx.currentTime, 0.06);
      this.wetGain.gain.setTargetAtTime(enabled ? 0.42 : 0.0, this.ctx.currentTime, 0.06);
    }
  }

  public getFrequencyBars(barCount = 24, sensitivity = 1.0): number[] {
    if (!this.isPlaying) {
      return Array(barCount).fill(0.06);
    }
    if (this.isSpeechTrack(this.activeTrack)) {
      const t = performance.now() / 170;
      return Array.from({ length: barCount }, (_, i) => {
        const wave = 0.28 + 0.24 * Math.sin(t + i * 0.45) + 0.14 * Math.cos(t * 1.7 - i * 0.3);
        return Math.max(0.08, Math.min(0.85, wave * sensitivity));
      });
    }
    if (!this.analyser) {
      return Array(barCount).fill(0.06);
    }
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    // Focus perceptual curve across voice + music range (bins 0..~75% of Nyquist)
    const usableBins = Math.max(12, Math.floor(data.length * 0.72));
    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const t0 = Math.pow(i / barCount, 1.35);
      const t1 = Math.pow((i + 1) / barCount, 1.35);
      const startBin = Math.min(usableBins - 1, Math.floor(t0 * usableBins));
      const endBin = Math.max(startBin + 1, Math.min(usableBins, Math.ceil(t1 * usableBins)));
      let peak = 0;
      for (let b = startBin; b < endBin; b++) {
        if (data[b] > peak) peak = data[b];
      }
      const scaled = (peak / 215) * sensitivity;
      bars.push(Math.max(0.06, Math.min(1, scaled)));
    }
    return bars;
  }

  public getWaveformSamples(sampleCount = 64, sensitivity = 1.0): number[] {
    if (!this.isPlaying) {
      return Array(sampleCount).fill(0);
    }
    if (this.isSpeechTrack(this.activeTrack)) {
      const t = performance.now() / 130;
      return Array.from({ length: sampleCount }, (_, i) =>
        Math.max(-0.8, Math.min(0.8, Math.sin(t + i * 0.35) * 0.36 * sensitivity))
      );
    }
    if (!this.analyser) {
      return Array(sampleCount).fill(0);
    }
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    const step = Math.max(1, Math.floor(data.length / sampleCount));
    const samples: number[] = [];
    for (let i = 0; i < sampleCount; i++) {
      const raw = (data[i * step] ?? 128) - 128;
      const norm = (raw / 128) * sensitivity;
      samples.push(Math.max(-1, Math.min(1, norm)));
    }
    return samples;
  }

  public getBassEnergy(sensitivity = 1.0): number {
    if (!this.isPlaying) return 0;
    if (this.isSpeechTrack(this.activeTrack)) {
      return Math.max(0.1, Math.min(0.7, (0.3 + 0.15 * Math.sin(performance.now() / 190)) * sensitivity));
    }
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    const lowBins = Math.max(4, Math.floor(data.length * 0.16));
    let sum = 0;
    for (let i = 0; i < lowBins; i++) {
      sum += data[i];
    }
    const avg = sum / (lowBins * 230);
    return Math.max(0, Math.min(1, avg * sensitivity));
  }

  public setBackgroundEndedCallback(cb: (() => void) | null) {
    this.onBgEndedCb = cb;
  }

  private ensureBgAudio() {
    if (!this.bgAudio) {
      this.bgAudio = new Audio();
      this.bgAudio.preload = 'auto';
      this.bgAudio.loop = this.bgLoop;
      this.bgAudio.volume = this.bgVolume;
      this.bgAudio.addEventListener('ended', () => {
        if (!this.bgAudio?.loop) {
          this.bgPlaying = false;
          this.onBgEndedCb?.();
        }
      });
    }
  }

  public async playBackgroundTrack(track: Track) {
    if (!track.audioUrl) return;
    this.ensureBgAudio();
    if (!this.bgAudio) return;

    this.bgTrack = track;
    this.bgAudio.loop = this.bgLoop;
    this.bgAudio.volume = this.bgVolume;

    if (this.bgAudio.src !== track.audioUrl) {
      this.bgAudio.src = track.audioUrl;
      this.bgAudio.load();
    }

    this.bgPlaying = true;
    try {
      await this.bgAudio.play();
    } catch {
      this.bgPlaying = false;
    }
  }

  public async resumeBackground() {
    if (!this.bgTrack || !this.bgTrack.audioUrl) return;
    await this.playBackgroundTrack(this.bgTrack);
  }

  public pauseBackground() {
    this.bgPlaying = false;
    if (this.bgAudio) {
      this.bgAudio.pause();
    }
  }

  public stopBackground() {
    this.bgPlaying = false;
    this.bgTrack = null;
    if (this.bgAudio) {
      this.bgAudio.pause();
      this.bgAudio.removeAttribute('src');
      this.bgAudio.load();
    }
  }

  public setBackgroundVolume(val: number) {
    this.bgVolume = Math.max(0, Math.min(1, val));
    if (this.bgAudio) {
      this.bgAudio.volume = this.bgVolume;
    }
  }

  public setBackgroundLoop(loop: boolean) {
    this.bgLoop = loop;
    if (this.bgAudio) {
      this.bgAudio.loop = loop;
    }
  }

  public isBackgroundPlaying(): boolean {
    return this.bgPlaying;
  }

  public isActivelyPlaying(): boolean {
    if (!this.isPlaying) return false;
    if (this.isSpeechTrack(this.activeTrack)) return true;
    if (!this.htmlAudio) return false;
    return !this.htmlAudio.paused && !this.htmlAudio.ended;
  }
}

export const audioEngine = new CaveAudioEngine();

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSecs = Math.floor(seconds);
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatSpentTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

export function formatInstalledDate(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp <= 0) return 'Unknown date';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleDateString();
  }
}

export function formatInstalledDateTime(timestamp?: number): string {
  if (!timestamp || !Number.isFinite(timestamp) || timestamp <= 0) return 'Unknown installation date';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}
