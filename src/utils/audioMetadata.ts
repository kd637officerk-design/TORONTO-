import { TrackChapter } from '../types/music';

export interface ExtractedAudioMeta {
  title?: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  durationSec?: number;
  chapters?: TrackChapter[];
}

export interface FormatSupportInfo {
  id: string;
  label: string;
  extensions: string;
  status: 'native' | 'supported' | 'limited' | 'unsupported';
  detail: string;
}

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4b: 'audio/mp4',
  m4a: 'audio/mp4',
  m4p: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  weba: 'audio/webm',
  webm: 'audio/webm',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  caf: 'audio/x-caf',
  '3gp': 'audio/3gpp',
  amr: 'audio/amr',
  mka: 'audio/x-matroska',
  wma: 'audio/x-ms-wma',
};

export function inferAudioMimeType(filename: string, declaredType?: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (ext && MIME_BY_EXT[ext]) {
    if (
      !declaredType ||
      declaredType === 'application/octet-stream' ||
      declaredType === 'video/mp4'
    ) {
      return MIME_BY_EXT[ext];
    }
  }
  return declaredType && declaredType !== 'application/octet-stream'
    ? declaredType
    : MIME_BY_EXT[ext] ?? 'audio/mpeg';
}

export function isSupportedDirectAudioFile(file: Pick<File, 'name' | 'type'>): boolean {
  if (file.type.startsWith('image/')) return false;
  if (file.type.startsWith('audio/') || file.type === 'video/mp4' || file.type === 'video/webm') {
    return true;
  }
  if (
    /\.(mp3|wav|ogg|oga|opus|m4a|m4b|m4p|mp4|flac|aac|wma|aiff|aif|alac|webm|weba|3gp|amr|mka|caf)$/i.test(
      file.name
    )
  ) {
    return true;
  }
  const isNonAudioExt = /\.(jpe?g|png|webp|gif|svg|txt|pdf|zip|rar|7z|json|xml|html?|xhtml|opf|ncx|smil|epub|daisy|apk|exe)$/i.test(
    file.name
  );
  return (!file.type || file.type === 'application/octet-stream') && !isNonAudioExt;
}

export function getRuntimeFormatSupportReport(): FormatSupportInfo[] {
  const probe =
    typeof document !== 'undefined' && typeof Audio !== 'undefined' ? new Audio() : null;

  const check = (mimes: string[]): boolean => {
    if (!probe || typeof probe.canPlayType !== 'function') return true;
    return mimes.some((m) => {
      const res = probe.canPlayType(m);
      return res === 'probably' || res === 'maybe';
    });
  };

  const speechAvailable =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  return [
    {
      id: 'mp3',
      label: 'MP3',
      extensions: '.mp3',
      status: check(['audio/mpeg', 'audio/mp3']) ? 'native' : 'unsupported',
      detail: 'ID3v2 cover art, metadata & embedded CHAP chapters',
    },
    {
      id: 'm4b',
      label: 'M4B / M4A',
      extensions: '.m4b .m4a',
      status: check(['audio/mp4; codecs="mp4a.40.2"', 'audio/mp4', 'audio/x-m4a'])
        ? 'native'
        : 'unsupported',
      detail: 'Audiobook cover art, Nero chpl chapters & resume bookmarks',
    },
    {
      id: 'aac',
      label: 'AAC',
      extensions: '.aac',
      status: check(['audio/aac', 'audio/mp4; codecs="mp4a.40.2"']) ? 'native' : 'limited',
      detail: 'ADTS / MP4 AAC playback with ID3 tag extraction',
    },
    {
      id: 'flac',
      label: 'FLAC',
      extensions: '.flac',
      status: check(['audio/flac', 'audio/x-flac']) ? 'native' : 'limited',
      detail: 'Lossless audio with Vorbis comments & embedded artwork',
    },
    {
      id: 'ogg',
      label: 'OGG / OPUS / WAV',
      extensions: '.ogg .opus .wav',
      status: check(['audio/ogg', 'audio/opus', 'audio/wav']) ? 'native' : 'limited',
      detail: 'Ogg Vorbis/Opus tags, WAV RIFF/ID3 & PCM playback',
    },
    {
      id: 'epub',
      label: 'EPUB',
      extensions: '.epub',
      status: 'supported',
      detail: speechAvailable
        ? 'Media Overlays audio + chapter text reader & Read-Aloud'
        : 'Media Overlays audio + full chapter text reader',
    },
    {
      id: 'daisy',
      label: 'DAISY',
      extensions: '.daisy .zip / ncc.html / .opf',
      status: 'supported',
      detail: 'DAISY 2.02 & DAISY 3 SMIL chapter navigation & audio playback',
    },
  ];
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readSyncSafe32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function decodeTextFrame(data: Uint8Array): string {
  if (data.length < 2) return '';
  const encoding = data[0];
  const payload = data.subarray(1);
  try {
    if (encoding === 1 || encoding === 2) {
      const decoder = new TextDecoder(encoding === 1 ? 'utf-16' : 'utf-16be');
      return decoder.decode(payload).replace(/\0/g, '').trim();
    }
    const decoder = new TextDecoder('utf-8');
    return decoder.decode(payload).replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

function detectImageMime(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

function parseFlacPictureBlock(block: Uint8Array): string | undefined {
  if (block.length <= 32) return undefined;
  const ascii = new TextDecoder('latin1');
  let pos = 4; // skip picture type
  const mimeLen = readUint32BE(block, pos);
  pos += 4;
  if (pos + mimeLen > block.length) return undefined;
  const mime = ascii.decode(block.subarray(pos, pos + mimeLen)) || 'image/jpeg';
  pos += mimeLen;
  if (pos + 4 > block.length) return undefined;
  const descLen = readUint32BE(block, pos);
  pos += 4 + descLen + 16; // skip desc + width/height/depth/colors
  if (pos + 4 <= block.length) {
    const picLen = readUint32BE(block, pos);
    pos += 4;
    if (pos + picLen <= block.length && picLen > 16) {
      const picBytes = block.subarray(pos, pos + picLen);
      const actualMime = mime.includes('/') ? mime : detectImageMime(picBytes);
      return URL.createObjectURL(new Blob([new Uint8Array(picBytes)], { type: actualMime }));
    }
  }
  return undefined;
}

function parseID3v2(bytes: Uint8Array, initialOffset = 0): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  if (
    bytes.length - initialOffset < 10 ||
    bytes[initialOffset] !== 0x49 ||
    bytes[initialOffset + 1] !== 0x44 ||
    bytes[initialOffset + 2] !== 0x33
  ) {
    return result;
  }

  const version = bytes[initialOffset + 3];
  const flags = bytes[initialOffset + 5];
  const tagSize = readSyncSafe32(bytes, initialOffset + 6);
  const limit = Math.min(bytes.length, initialOffset + 10 + tagSize);

  let offset = initialOffset + 10;
  // Skip extended header if present
  if ((flags & 0x40) !== 0 && offset + 4 <= limit) {
    const extSize =
      version === 4 ? readSyncSafe32(bytes, offset) : readUint32BE(bytes, offset);
    offset += version === 4 ? extSize : extSize + 4;
  }

  const decoder = new TextDecoder('latin1');
  const chapters: TrackChapter[] = [];

  while (offset + (version === 2 ? 6 : 10) <= limit) {
    if (bytes[offset] === 0) break;

    let frameId = '';
    let frameSize = 0;
    let headerLen = 10;

    if (version === 2) {
      headerLen = 6;
      frameId = decoder.decode(bytes.subarray(offset, offset + 3));
      frameSize =
        (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5];
    } else {
      frameId = decoder.decode(bytes.subarray(offset, offset + 4));
      frameSize =
        version === 4
          ? readSyncSafe32(bytes, offset + 4)
          : readUint32BE(bytes, offset + 4);
    }

    if (!frameId.trim() || frameSize <= 0 || offset + headerLen + frameSize > limit) {
      break;
    }

    const frameData = bytes.subarray(offset + headerLen, offset + headerLen + frameSize);

    if (frameId === 'TIT2' || frameId === 'TT2') {
      result.title = decodeTextFrame(frameData) || result.title;
    } else if (frameId === 'TPE1' || frameId === 'TP1') {
      result.artist = decodeTextFrame(frameData) || result.artist;
    } else if (frameId === 'TPE2' || frameId === 'TP2') {
      result.artist = result.artist || decodeTextFrame(frameData);
    } else if (frameId === 'TALB' || frameId === 'TAL') {
      result.album = decodeTextFrame(frameData) || result.album;
    } else if (frameId === 'CHAP' && frameData.length > 17) {
      // ID3v2 Chapter Frame: elementID (null-terminated) + startTime(4) + endTime(4) + startOffset(4) + endOffset(4) + sub-frames
      let pos = 0;
      while (pos < frameData.length && frameData[pos] !== 0) pos++;
      const elemId = decoder.decode(frameData.subarray(0, pos)).trim();
      pos += 1; // skip null terminator
      if (pos + 16 <= frameData.length) {
        const startMs = readUint32BE(frameData, pos);
        const endMs = readUint32BE(frameData, pos + 4);
        let subPos = pos + 16;
        let chapTitle = '';
        while (subPos + 10 <= frameData.length) {
          if (frameData[subPos] === 0) break;
          const subId = decoder.decode(frameData.subarray(subPos, subPos + 4));
          const subSize =
            version === 4
              ? readSyncSafe32(frameData, subPos + 4)
              : readUint32BE(frameData, subPos + 4);
          if (subSize <= 0 || subPos + 10 + subSize > frameData.length) break;
          if (subId === 'TIT2') {
            chapTitle = decodeTextFrame(frameData.subarray(subPos + 10, subPos + 10 + subSize));
          }
          subPos += 10 + subSize;
        }
        chapters.push({
          id: `id3-ch-${chapters.length + 1}`,
          title: chapTitle || elemId || `Chapter ${chapters.length + 1}`,
          startTime: Math.max(0, startMs / 1000),
          endTime:
            endMs !== 0xffffffff && endMs > startMs ? endMs / 1000 : undefined,
        });
      }
    } else if ((frameId === 'APIC' || frameId === 'PIC') && !result.artworkUrl) {
      const encoding = frameData[0];
      let pos = 1;
      let mime = 'image/jpeg';

      if (frameId === 'PIC') {
        const imgFmt = decoder.decode(frameData.subarray(1, 4)).toLowerCase();
        mime = imgFmt === 'png' ? 'image/png' : 'image/jpeg';
        pos = 4;
      } else {
        let mimeEnd = pos;
        while (mimeEnd < frameData.length && frameData[mimeEnd] !== 0) mimeEnd++;
        const rawMime = decoder.decode(frameData.subarray(pos, mimeEnd)).trim();
        if (rawMime.includes('/')) mime = rawMime;
        else if (rawMime.toLowerCase().includes('png')) mime = 'image/png';
        pos = mimeEnd + 1;
      }

      pos += 1; // picture type byte

      if (encoding === 1 || encoding === 2) {
        while (
          pos + 1 < frameData.length &&
          !(frameData[pos] === 0 && frameData[pos + 1] === 0)
        ) {
          pos += 2;
        }
        pos += 2;
      } else {
        while (pos < frameData.length && frameData[pos] !== 0) pos++;
        pos += 1;
      }

      if (pos < frameData.length) {
        const imgBytes = frameData.subarray(pos);
        const actualMime = mime === '-->' ? 'image/jpeg' : detectImageMime(imgBytes);
        if (imgBytes.length > 16) {
          const blob = new Blob([new Uint8Array(imgBytes)], { type: actualMime });
          result.artworkUrl = URL.createObjectURL(blob);
        }
      }
    }

    offset += headerLen + frameSize;
  }

  if (chapters.length > 0) {
    chapters.sort((a, b) => a.startTime - b.startTime);
    result.chapters = chapters;
  }

  return result;
}

function parseNeroChapters(bytes: Uint8Array, start: number, end: number): TrackChapter[] {
  // 'chpl' full box: 4 bytes version/flags + 1 byte reserved/unknown + 4 bytes (v1) or 1 byte (v0) count
  if (end - start < 9) return [];
  const version = bytes[start];
  const utf8 = new TextDecoder('utf-8');
  let pos = start + 4; // skip version/flags

  let count = 0;
  if (version === 1) {
    if (pos + 5 > end) return [];
    pos += 1; // reserved byte
    count = readUint32BE(bytes, pos);
    pos += 4;
  } else {
    count = bytes[pos];
    pos += 1;
  }

  const chapters: TrackChapter[] = [];
  const safeCount = Math.min(count, 2000);
  for (let i = 0; i < safeCount && pos + 9 <= end; i++) {
    const hi = readUint32BE(bytes, pos);
    const lo = readUint32BE(bytes, pos + 4);
    pos += 8;
    const titleLen = bytes[pos];
    pos += 1;
    if (pos + titleLen > end) break;
    const rawTitle = utf8.decode(bytes.subarray(pos, pos + titleLen)).replace(/\0/g, '').trim();
    pos += titleLen;

    // Timestamps in chpl are 100-nanosecond units (10,000,000 per second)
    const ticks100ns = hi * 4294967296 + lo;
    const startSec = Math.max(0, ticks100ns / 10_000_000);
    chapters.push({
      id: `m4b-ch-${i + 1}`,
      title: rawTitle || `Chapter ${i + 1}`,
      startTime: startSec,
    });
  }

  for (let i = 0; i < chapters.length - 1; i++) {
    chapters[i].endTime = chapters[i + 1].startTime;
  }

  return chapters;
}

function parseMP4Atoms(
  bytes: Uint8Array,
  start: number,
  end: number,
  out: ExtractedAudioMeta,
  depth = 0
) {
  if (depth > 8) return;
  const decoder = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8');
  let offset = start;

  while (offset + 8 <= end) {
    let size = readUint32BE(bytes, offset);
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    let headerSize = 8;

    if (size === 1 && offset + 16 <= end) {
      size = readUint32BE(bytes, offset + 12);
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    if (size < 8 || offset + size > end) break;
    const atomEnd = offset + size;

    if (type === 'moov' || type === 'udta' || type === 'ilst') {
      parseMP4Atoms(bytes, offset + headerSize, atomEnd, out, depth + 1);
    } else if (type === 'meta') {
      parseMP4Atoms(bytes, offset + headerSize + 4, atomEnd, out, depth + 1);
    } else if (type === 'chpl' && (!out.chapters || out.chapters.length === 0)) {
      const parsedChapters = parseNeroChapters(bytes, offset + headerSize, atomEnd);
      if (parsedChapters.length > 0) {
        out.chapters = parsedChapters;
      }
    } else if (
      type === 'covr' ||
      type === '\xa9nam' ||
      type === '\xa9ART' ||
      type === 'aART' ||
      type === '\xa9alb' ||
      type === '\xa9wrt'
    ) {
      let sub = offset + headerSize;
      while (sub + 16 <= atomEnd) {
        const subSize = readUint32BE(bytes, sub);
        const subType = decoder.decode(bytes.subarray(sub + 4, sub + 8));
        if (subSize < 16 || sub + subSize > atomEnd) break;
        if (subType === 'data') {
          const payload = bytes.subarray(sub + 16, sub + subSize);
          if (type === 'covr' && !out.artworkUrl && payload.length > 16) {
            const mime = detectImageMime(payload);
            out.artworkUrl = URL.createObjectURL(
              new Blob([new Uint8Array(payload)], { type: mime })
            );
          } else if (type === '\xa9nam') {
            out.title = utf8.decode(payload).trim() || out.title;
          } else if (type === '\xa9ART' || type === 'aART' || type === '\xa9wrt') {
            out.artist = out.artist || utf8.decode(payload).trim() || out.artist;
          } else if (type === '\xa9alb') {
            out.album = utf8.decode(payload).trim() || out.album;
          }
        }
        sub += subSize;
      }
    }

    offset = atomEnd;
  }
}

function parseVorbisCommentBlock(block: Uint8Array, out: ExtractedAudioMeta) {
  if (block.length <= 8) return;
  const utf8 = new TextDecoder('utf-8');
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  let pos = 0;
  const vendorLen = view.getUint32(pos, true);
  pos += 4 + vendorLen;
  if (pos + 4 > block.length) return;
  const count = view.getUint32(pos, true);
  pos += 4;

  const chapterTimes = new Map<string, number>();
  const chapterNames = new Map<string, string>();

  for (let i = 0; i < count && pos + 4 <= block.length; i++) {
    const len = view.getUint32(pos, true);
    pos += 4;
    if (pos + len > block.length) break;
    const entry = utf8.decode(block.subarray(pos, pos + len));
    pos += len;
    const eqIdx = entry.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = entry.slice(0, eqIdx).toUpperCase();
    const val = entry.slice(eqIdx + 1).trim();

    if (key === 'TITLE') out.title = val;
    else if (key === 'ARTIST' || key === 'ALBUMARTIST' || key === 'AUTHOR') {
      out.artist = out.artist || val;
    } else if (key === 'ALBUM') {
      out.album = val;
    } else if (key === 'METADATA_BLOCK_PICTURE' && !out.artworkUrl) {
      try {
        const raw = atob(val);
        const bytes = new Uint8Array(raw.length);
        for (let j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
        out.artworkUrl = parseFlacPictureBlock(bytes) ?? out.artworkUrl;
      } catch {
        // ignore invalid base64 picture
      }
    } else {
      const chapMatch = key.match(/^CHAPTER(\d+)(NAME)?$/);
      if (chapMatch) {
        const idx = chapMatch[1];
        if (chapMatch[2] === 'NAME') {
          chapterNames.set(idx, val);
        } else {
          const secs = parseTimestampToSeconds(val);
          if (secs !== null) chapterTimes.set(idx, secs);
        }
      }
    }
  }

  if (chapterTimes.size > 0 && (!out.chapters || out.chapters.length === 0)) {
    const chaps: TrackChapter[] = [];
    for (const [idx, startTime] of chapterTimes.entries()) {
      chaps.push({
        id: `vorbis-ch-${idx}`,
        title: chapterNames.get(idx) || `Chapter ${Number.parseInt(idx, 10) || idx}`,
        startTime,
      });
    }
    chaps.sort((a, b) => a.startTime - b.startTime);
    out.chapters = chaps;
  }
}

export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(/^npt=/i, '').replace(/s$/i, '');
  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    return Number.parseFloat(cleaned);
  }
  const parts = cleaned.split(':').map((p) => Number.parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

function parseFlac(bytes: Uint8Array): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x66 ||
    bytes[1] !== 0x4c ||
    bytes[2] !== 0x61 ||
    bytes[3] !== 0x43
  ) {
    return result;
  }

  let offset = 4;

  while (offset + 4 <= bytes.length) {
    const headerByte = bytes[offset];
    const isLast = (headerByte & 0x80) !== 0;
    const blockType = headerByte & 0x7f;
    const blockSize =
      (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    offset += 4;

    if (offset + blockSize > bytes.length) break;
    const block = bytes.subarray(offset, offset + blockSize);

    if (blockType === 0 && block.length >= 18) {
      // STREAMINFO: bytes 10..17 hold sampleRate (20 bits), channels (3 bits), bps (5 bits), totalSamples (36 bits)
      const sampleRate =
        (block[10] << 12) | (block[11] << 4) | ((block[12] & 0xf0) >>> 4);
      const totalSamplesHigh = block[13] & 0x0f;
      const totalSamplesLow = readUint32BE(block, 14);
      const totalSamples = totalSamplesHigh * 4294967296 + totalSamplesLow;
      if (sampleRate > 0 && totalSamples > 0) {
        result.durationSec = Math.round(totalSamples / sampleRate);
      }
    } else if (blockType === 6 && !result.artworkUrl) {
      result.artworkUrl = parseFlacPictureBlock(block);
    } else if (blockType === 4) {
      parseVorbisCommentBlock(block, result);
    }

    offset += blockSize;
    if (isLast) break;
  }

  return result;
}

function parseOggComments(bytes: Uint8Array): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  if (bytes.length < 32 || bytes[0] !== 0x4f || bytes[1] !== 0x67 || bytes[2] !== 0x67 || bytes[3] !== 0x53) {
    return result;
  }

  // Locate Vorbis comment signature (\x03vorbis) or OpusTags in the first chunk of pages
  const searchLimit = Math.min(bytes.length, 512 * 1024);
  const latin = new TextDecoder('latin1');
  const headStr = latin.decode(bytes.subarray(0, searchLimit));

  const opusIdx = headStr.indexOf('OpusTags');
  if (opusIdx !== -1 && opusIdx + 8 < searchLimit) {
    parseVorbisCommentBlock(bytes.subarray(opusIdx + 8, searchLimit), result);
    return result;
  }

  const vorbisIdx = headStr.indexOf('\x03vorbis');
  if (vorbisIdx !== -1 && vorbisIdx + 7 < searchLimit) {
    parseVorbisCommentBlock(bytes.subarray(vorbisIdx + 7, searchLimit), result);
    return result;
  }

  return result;
}

function parseWavRiff(bytes: Uint8Array): ExtractedAudioMeta {
  const result: ExtractedAudioMeta = {};
  if (
    bytes.length < 16 ||
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46
  ) {
    return result;
  }

  const ascii = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8');
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const chunkId = ascii.decode(bytes.subarray(offset, offset + 4));
    const chunkSize = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(bytes.length, dataStart + chunkSize);

    if (chunkId === 'id3 ' || chunkId === 'ID3 ') {
      const id3Meta = parseID3v2(bytes, dataStart);
      return { ...result, ...id3Meta };
    }

    if (chunkId === 'LIST' && dataStart + 4 <= dataEnd) {
      const listType = ascii.decode(bytes.subarray(dataStart, dataStart + 4));
      if (listType === 'INFO') {
        let sub = dataStart + 4;
        while (sub + 8 <= dataEnd) {
          const infoId = ascii.decode(bytes.subarray(sub, sub + 4));
          const infoSize = readUint32LE(bytes, sub + 4);
          const infoValStart = sub + 8;
          const infoValEnd = Math.min(dataEnd, infoValStart + infoSize);
          const val = utf8.decode(bytes.subarray(infoValStart, infoValEnd)).replace(/\0/g, '').trim();
          if (infoId === 'INAM' && val) result.title = val;
          else if (infoId === 'IART' && val) result.artist = val;
          else if (infoId === 'IPRD' && val) result.album = val;
          sub = infoValStart + infoSize + (infoSize % 2);
        }
      }
    }

    if (chunkSize === 0 && chunkId === '\0\0\0\0') break;
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  return result;
}

async function findMP4Box(
  file: File,
  targetType: string,
  rangeStart: number,
  rangeEnd: number
): Promise<{ start: number; end: number; headerSize: number } | null> {
  const decoder = new TextDecoder('latin1');
  let offset = rangeStart;
  let steps = 0;

  while (offset + 8 <= rangeEnd && steps < 128) {
    steps++;
    const hdrBuf = await file.slice(offset, Math.min(offset + 16, rangeEnd)).arrayBuffer();
    const hdr = new Uint8Array(hdrBuf);
    if (hdr.length < 8) break;

    let size = readUint32BE(hdr, 0);
    const type = decoder.decode(hdr.subarray(4, 8));
    let headerSize = 8;

    if (size === 1 && hdr.length >= 16) {
      const hi = readUint32BE(hdr, 8);
      const lo = readUint32BE(hdr, 12);
      size = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = rangeEnd - offset;
    }

    if (size < 8 || offset + size > rangeEnd) break;
    if (type === targetType) {
      return { start: offset, end: offset + size, headerSize };
    }
    offset += size;
  }

  return null;
}

export async function extractAudioMetadata(file: File): Promise<ExtractedAudioMeta> {
  try {
    // Read first 8MB (covers ID3v2, FLAC, OGG/OPUS, WAV, and fast-start M4B/M4A)
    const headLimit = Math.min(file.size, 8 * 1024 * 1024);
    const headBuf = await file.slice(0, headLimit).arrayBuffer();
    const headBytes = new Uint8Array(headBuf);

    // ID3v2 (MP3 / AAC with ID3)
    if (headBytes[0] === 0x49 && headBytes[1] === 0x44 && headBytes[2] === 0x33) {
      return parseID3v2(headBytes);
    }

    // FLAC
    if (
      headBytes[0] === 0x66 &&
      headBytes[1] === 0x4c &&
      headBytes[2] === 0x61 &&
      headBytes[3] === 0x43
    ) {
      return parseFlac(headBytes);
    }

    // OGG / OPUS
    if (
      headBytes[0] === 0x4f &&
      headBytes[1] === 0x67 &&
      headBytes[2] === 0x67 &&
      headBytes[3] === 0x53
    ) {
      return parseOggComments(headBytes);
    }

    // RIFF / WAV
    if (
      headBytes[0] === 0x52 &&
      headBytes[1] === 0x49 &&
      headBytes[2] === 0x46 &&
      headBytes[3] === 0x46
    ) {
      return parseWavRiff(headBytes);
    }

    // MP4 / M4A / M4B Audiobooks / AAC in MP4 container
    const ftypSig =
      headBytes.length > 8 &&
      headBytes[4] === 0x66 &&
      headBytes[5] === 0x74 &&
      headBytes[6] === 0x79 &&
      headBytes[7] === 0x70;

    if (ftypSig || /\.(m4a|m4b|mp4|aac)$/i.test(file.name)) {
      const out: ExtractedAudioMeta = {};
      parseMP4Atoms(headBytes, 0, headBytes.length, out);

      // Walk MP4 top-level boxes directly so multi-hundred-MB M4B audiobooks with 'moov' after 'mdat' still extract cover art & chapters
      if (!out.artworkUrl || !out.chapters?.length) {
        const moov = await findMP4Box(file, 'moov', 0, file.size);
        if (moov) {
          const udta = await findMP4Box(file, 'udta', moov.start + moov.headerSize, moov.end);
          if (udta && udta.end - udta.start <= 24 * 1024 * 1024) {
            const udtaBuf = await file.slice(udta.start, udta.end).arrayBuffer();
            parseMP4Atoms(new Uint8Array(udtaBuf), 0, udtaBuf.byteLength, out);
          } else if (moov.end - moov.start <= 24 * 1024 * 1024) {
            const moovBuf = await file.slice(moov.start, moov.end).arrayBuffer();
            parseMP4Atoms(new Uint8Array(moovBuf), 0, moovBuf.byteLength, out);
          }
        }
      }
      return out;
    }

    return {};
  } catch {
    return {};
  }
}
