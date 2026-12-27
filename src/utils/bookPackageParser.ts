import {
  BlobReader,
  BlobWriter,
  configure,
  Entry,
  FileEntry,
  TextWriter,
  ZipReader,
} from '@zip.js/zip.js';
import { BookTextSection, TrackChapter } from '../types/music';
import { inferAudioMimeType, parseTimestampToSeconds } from './audioMetadata';

// Avoid web worker CSP/file:// issues across Electron, Android WebView, and Vite PWA
configure({ useWebWorkers: false });

export interface ParsedPackageItem {
  file: File | null;
  title: string;
  artist: string;
  album: string;
  format: string;
  playbackMode: 'audio' | 'speech';
  artworkUrl?: string;
  durationHint?: number;
  chapters?: TrackChapter[];
  bookSections?: BookTextSection[];
  seriesName?: string;
  fingerprintHint?: string;
}

export interface ParsedPackageResult {
  items: ParsedPackageItem[];
  consumedFileNames: Set<string>;
  errorMessage?: string;
}

function normalizeZipPath(raw: string): string {
  const clean = raw.split('#')[0].split('?')[0].replace(/\\/g, '/').trim();
  const parts: string[] = [];
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

function resolveRelativePath(baseFilePath: string, relativeHref: string): string {
  const cleanHref = relativeHref.split('#')[0].split('?')[0].trim();
  if (!cleanHref) return '';
  let decoded = cleanHref;
  try {
    decoded = decodeURIComponent(cleanHref);
  } catch {
    // keep raw if malformed percent encoding
  }
  if (decoded.startsWith('/')) {
    return normalizeZipPath(decoded.slice(1));
  }
  const slashIdx = baseFilePath.lastIndexOf('/');
  const dir = slashIdx >= 0 ? baseFilePath.slice(0, slashIdx + 1) : '';
  return normalizeZipPath(`${dir}${decoded}`);
}

function basenameNoExt(path: string): string {
  const file = path.split('/').pop() ?? path;
  return file.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

function isAudioPath(path: string): boolean {
  return /\.(mp3|m4a|m4b|m4p|mp4|aac|flac|ogg|oga|opus|wav|weba|webm|aif|aiff|caf|3gp|amr|mka|wma)$/i.test(
    path
  );
}

function isImagePath(path: string): boolean {
  return /\.(jpe?g|png|webp|gif|bmp)$/i.test(path);
}

function inferImageMime(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

function parseXmlOrHtml(source: string, preferXml = true): Document {
  const parser = new DOMParser();
  if (preferXml) {
    const xmlDoc = parser.parseFromString(source, 'application/xml');
    if (!xmlDoc.querySelector('parsererror')) {
      return xmlDoc;
    }
  }
  return parser.parseFromString(source, 'text/html');
}

function getElementsByLocalName(root: ParentNode, localName: string): Element[] {
  const target = localName.toLowerCase();
  const out: Element[] = [];
  const all = root.querySelectorAll('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if ((el.localName || el.tagName).toLowerCase() === target) {
      out.push(el);
    }
  }
  return out;
}

function firstTextByLocalName(root: ParentNode, localNames: string[]): string {
  for (const name of localNames) {
    const els = getElementsByLocalName(root, name);
    for (const el of els) {
      const txt = el.textContent?.replace(/\s+/g, ' ').trim();
      if (txt) return txt;
    }
  }
  return '';
}

function extractReadableTextFromHtml(htmlOrXhtml: string): {
  heading: string;
  text: string;
  wordCount: number;
} {
  const doc = new DOMParser().parseFromString(htmlOrXhtml, 'text/html');
  const removeNodes = doc.querySelectorAll('script, style, svg, nav[epub\\:type="toc"]');
  removeNodes.forEach((n) => n.remove());

  const headingEl = doc.querySelector('h1, h2, h3, title');
  const heading = headingEl?.textContent?.replace(/\s+/g, ' ').trim() || '';

  const blocks = doc.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, div.paragraph');
  const paragraphs: string[] = [];
  const seen = new Set<string>();

  if (blocks.length > 0) {
    blocks.forEach((b) => {
      const t = b.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      if (t.length >= 2 && !seen.has(t)) {
        seen.add(t);
        paragraphs.push(t);
      }
    });
  }

  const text =
    paragraphs.length > 0
      ? paragraphs.join('\n\n')
      : (doc.body?.textContent ?? doc.documentElement?.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim();

  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
  return { heading, text, wordCount };
}

interface ArchiveAccessor {
  paths: string[];
  findPathCaseInsensitive: (candidate: string) => string | undefined;
  readText: (path: string) => Promise<string | null>;
  readFile: (path: string, mimeOverride?: string) => Promise<File | null>;
  readImageObjectUrl: (path: string) => Promise<string | undefined>;
}

function createZipAccessor(entries: Entry[]): ArchiveAccessor {
  const entryMap = new Map<string, FileEntry>();
  const lowerMap = new Map<string, string>();
  const paths: string[] = [];

  for (const entry of entries) {
    if (entry.directory) continue;
    const norm = normalizeZipPath(entry.filename);
    if (!norm) continue;
    entryMap.set(norm, entry);
    lowerMap.set(norm.toLowerCase(), norm);
    paths.push(norm);
  }

  const findPathCaseInsensitive = (candidate: string): string | undefined => {
    const norm = normalizeZipPath(candidate);
    if (entryMap.has(norm)) return norm;
    return lowerMap.get(norm.toLowerCase());
  };

  const readText = async (path: string): Promise<string | null> => {
    const actual = findPathCaseInsensitive(path);
    if (!actual) return null;
    const entry = entryMap.get(actual);
    if (!entry || !entry.getData) return null;
    try {
      return await entry.getData(new TextWriter());
    } catch {
      return null;
    }
  };

  const readFile = async (path: string, mimeOverride?: string): Promise<File | null> => {
    const actual = findPathCaseInsensitive(path);
    if (!actual) return null;
    const entry = entryMap.get(actual);
    if (!entry || !entry.getData) return null;
    try {
      const name = actual.split('/').pop() || 'audio.mp3';
      const mime = mimeOverride || inferAudioMimeType(name);
      const blob = await entry.getData(new BlobWriter(mime));
      return new File([blob], name, { type: mime, lastModified: Date.now() });
    } catch {
      return null;
    }
  };

  const readImageObjectUrl = async (path: string): Promise<string | undefined> => {
    const actual = findPathCaseInsensitive(path);
    if (!actual) return undefined;
    const entry = entryMap.get(actual);
    if (!entry || !entry.getData) return undefined;
    try {
      const mime = inferImageMime(actual);
      const blob = await entry.getData(new BlobWriter(mime));
      if (blob.size < 16) return undefined;
      return URL.createObjectURL(blob);
    } catch {
      return undefined;
    }
  };

  return { paths, findPathCaseInsensitive, readText, readFile, readImageObjectUrl };
}

function createLooseFilesAccessor(files: File[]): ArchiveAccessor {
  const fileMap = new Map<string, File>();
  const lowerMap = new Map<string, string>();
  const baseMap = new Map<string, string>();
  const paths: string[] = [];

  for (const file of files) {
    const rel = normalizeZipPath(
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    );
    if (!rel) continue;
    fileMap.set(rel, file);
    lowerMap.set(rel.toLowerCase(), rel);
    baseMap.set(file.name.toLowerCase(), rel);
    paths.push(rel);
  }

  const findPathCaseInsensitive = (candidate: string): string | undefined => {
    const norm = normalizeZipPath(candidate);
    if (fileMap.has(norm)) return norm;
    const lower = lowerMap.get(norm.toLowerCase());
    if (lower) return lower;
    const justBase = norm.split('/').pop()?.toLowerCase();
    return justBase ? baseMap.get(justBase) : undefined;
  };

  const readText = async (path: string): Promise<string | null> => {
    const actual = findPathCaseInsensitive(path);
    if (!actual) return null;
    const file = fileMap.get(actual);
    if (!file) return null;
    try {
      return await file.text();
    } catch {
      return null;
    }
  };

  const readFile = async (path: string, mimeOverride?: string): Promise<File | null> => {
    const actual = findPathCaseInsensitive(path);
    if (!actual) return null;
    const file = fileMap.get(actual);
    if (!file) return null;
    if (mimeOverride && file.type !== mimeOverride) {
      return new File([file], file.name, { type: mimeOverride, lastModified: file.lastModified });
    }
    return file;
  };

  const readImageObjectUrl = async (path: string): Promise<string | undefined> => {
    const actual = findPathCaseInsensitive(path);
    if (!actual) return undefined;
    const file = fileMap.get(actual);
    if (!file) return undefined;
    return URL.createObjectURL(file);
  };

  return { paths, findPathCaseInsensitive, readText, readFile, readImageObjectUrl };
}

async function parseSmilAudioClips(
  accessor: ArchiveAccessor,
  smilPath: string
): Promise<
  Array<{
    audioPath: string;
    clipBegin: number;
    clipEnd?: number;
    textPath?: string;
    labelHint?: string;
  }>
> {
  const smilText = await accessor.readText(smilPath);
  if (!smilText) return [];
  const doc = parseXmlOrHtml(smilText, true);
  const audioEls = getElementsByLocalName(doc, 'audio');
  const clips: Array<{
    audioPath: string;
    clipBegin: number;
    clipEnd?: number;
    textPath?: string;
    labelHint?: string;
  }> = [];

  for (const el of audioEls) {
    const src = el.getAttribute('src');
    if (!src) continue;
    const resolvedAudio = resolveRelativePath(smilPath, src);
    if (!resolvedAudio) continue;

    const rawBegin =
      el.getAttribute('clip-begin') || el.getAttribute('clipBegin') || '0';
    const rawEnd = el.getAttribute('clip-end') || el.getAttribute('clipEnd') || '';
    const clipBegin = parseTimestampToSeconds(rawBegin) ?? 0;
    const parsedEnd = rawEnd ? parseTimestampToSeconds(rawEnd) : null;
    const clipEnd = parsedEnd !== null && parsedEnd > clipBegin ? parsedEnd : undefined;

    let textPath: string | undefined;
    let labelHint: string | undefined;
    const parent = el.parentElement;
    if (parent) {
      const siblingText = getElementsByLocalName(parent, 'text')[0];
      const textSrc = siblingText?.getAttribute('src');
      if (textSrc) {
        textPath = resolveRelativePath(smilPath, textSrc);
      }
      labelHint = parent.getAttribute('id') || undefined;
    }

    clips.push({ audioPath: resolvedAudio, clipBegin, clipEnd, textPath, labelHint });
  }

  return clips;
}

async function findFallbackCoverUrl(accessor: ArchiveAccessor): Promise<string | undefined> {
  const imagePaths = accessor.paths.filter(isImagePath);
  if (imagePaths.length === 0) return undefined;
  const preferred =
    imagePaths.find((p) => /cover|folder|front|jacket|poster|art/i.test(p)) ?? imagePaths[0];
  return accessor.readImageObjectUrl(preferred);
}

async function parseEpubArchive(
  accessor: ArchiveAccessor,
  sourceFile: File
): Promise<ParsedPackageItem[]> {
  const containerXml = await accessor.readText('META-INF/container.xml');
  let opfPath = '';
  if (containerXml) {
    const cDoc = parseXmlOrHtml(containerXml, true);
    const rootfile = getElementsByLocalName(cDoc, 'rootfile')[0];
    opfPath = normalizeZipPath(rootfile?.getAttribute('full-path') ?? '');
  }
  if (!opfPath) {
    opfPath = accessor.paths.find((p) => /\.opf$/i.test(p)) ?? '';
  }
  if (!opfPath) {
    throw new Error('EPUB package OPF manifest not found.');
  }

  const opfText = await accessor.readText(opfPath);
  if (!opfText) {
    throw new Error('Unable to read EPUB package OPF.');
  }

  const opfDoc = parseXmlOrHtml(opfText, true);
  const bookTitle =
    firstTextByLocalName(opfDoc, ['title']) || basenameNoExt(sourceFile.name) || 'EPUB Book';
  const author = firstTextByLocalName(opfDoc, ['creator']) || 'EPUB Author';

  // Manifest lookup
  const manifestById = new Map<
    string,
    { id: string; href: string; fullPath: string; mediaType: string; properties: string; mediaOverlay: string }
  >();
  for (const item of getElementsByLocalName(opfDoc, 'item')) {
    const id = item.getAttribute('id') || '';
    const href = item.getAttribute('href') || '';
    if (!id || !href) continue;
    manifestById.set(id, {
      id,
      href,
      fullPath: resolveRelativePath(opfPath, href),
      mediaType: item.getAttribute('media-type') || '',
      properties: item.getAttribute('properties') || '',
      mediaOverlay: item.getAttribute('media-overlay') || '',
    });
  }

  // Cover artwork resolution
  let coverPath: string | undefined;
  for (const item of manifestById.values()) {
    if (item.properties.split(/\s+/).includes('cover-image')) {
      coverPath = item.fullPath;
      break;
    }
  }
  if (!coverPath) {
    for (const meta of getElementsByLocalName(opfDoc, 'meta')) {
      if (meta.getAttribute('name') === 'cover') {
        const coverId = meta.getAttribute('content') || '';
        const found = manifestById.get(coverId);
        if (found) {
          coverPath = found.fullPath;
          break;
        }
      }
    }
  }
  const artworkUrl = coverPath
    ? await accessor.readImageObjectUrl(coverPath)
    : await findFallbackCoverUrl(accessor);

  // Extract chapter label map from NCX or EPUB3 nav
  const navLabelMap = new Map<string, string>();
  const ncxItem = Array.from(manifestById.values()).find(
    (m) => m.mediaType === 'application/x-dtbncx+xml' || /\.ncx$/i.test(m.fullPath)
  );
  if (ncxItem) {
    const ncxText = await accessor.readText(ncxItem.fullPath);
    if (ncxText) {
      const ncxDoc = parseXmlOrHtml(ncxText, true);
      for (const navPoint of getElementsByLocalName(ncxDoc, 'navPoint')) {
        const label = firstTextByLocalName(navPoint, ['text']);
        const contentEl = getElementsByLocalName(navPoint, 'content')[0];
        const src = contentEl?.getAttribute('src') || '';
        if (label && src) {
          const targetPath = resolveRelativePath(ncxItem.fullPath, src);
          if (!navLabelMap.has(targetPath)) {
            navLabelMap.set(targetPath, label);
          }
        }
      }
    }
  }

  const navItem = Array.from(manifestById.values()).find((m) =>
    m.properties.split(/\s+/).includes('nav')
  );
  if (navItem) {
    const navText = await accessor.readText(navItem.fullPath);
    if (navText) {
      const navDoc = new DOMParser().parseFromString(navText, 'text/html');
      navDoc.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        const label = a.textContent?.replace(/\s+/g, ' ').trim() || '';
        if (href && label) {
          const targetPath = resolveRelativePath(navItem.fullPath, href);
          if (!navLabelMap.has(targetPath)) {
            navLabelMap.set(targetPath, label);
          }
        }
      });
    }
  }

  // Walk spine in reading order
  const spineRefs = getElementsByLocalName(opfDoc, 'itemref')
    .map((el) => el.getAttribute('idref') || '')
    .filter(Boolean);

  const spineItems =
    spineRefs.length > 0
      ? spineRefs.map((id) => manifestById.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x))
      : Array.from(manifestById.values()).filter((m) =>
          /html|xhtml/i.test(m.mediaType) || /\.(xhtml|html|htm)$/i.test(m.fullPath)
        );

  const bookSections: BookTextSection[] = [];
  const audioOrder: string[] = [];
  const chaptersByAudio = new Map<string, TrackChapter[]>();
  let totalWords = 0;

  for (let i = 0; i < spineItems.length; i++) {
    const sp = spineItems[i];
    const docText = await accessor.readText(sp.fullPath);
    const parsed = docText ? extractReadableTextFromHtml(docText) : { heading: '', text: '', wordCount: 0 };
    const sectionTitle =
      navLabelMap.get(sp.fullPath) ||
      parsed.heading ||
      `Section ${bookSections.length + 1}`;

    if (parsed.text && parsed.wordCount > 0) {
      bookSections.push({
        id: `epub-sec-${bookSections.length + 1}`,
        title: sectionTitle,
        text: parsed.text,
      });
      totalWords += parsed.wordCount;
    }

    if (sp.mediaOverlay) {
      const smilItem = manifestById.get(sp.mediaOverlay);
      if (smilItem) {
        const clips = await parseSmilAudioClips(accessor, smilItem.fullPath);
        for (const clip of clips) {
          const actual = accessor.findPathCaseInsensitive(clip.audioPath);
          if (!actual) continue;
          if (!audioOrder.includes(actual)) {
            audioOrder.push(actual);
          }
          const arr = chaptersByAudio.get(actual) ?? [];
          const alreadyHasStart = arr.some((c) => Math.abs(c.startTime - clip.clipBegin) < 0.4);
          if (!alreadyHasStart) {
            arr.push({
              id: `smil-ch-${arr.length + 1}`,
              title: sectionTitle,
              startTime: clip.clipBegin,
              endTime: clip.clipEnd,
            });
            chaptersByAudio.set(actual, arr);
          }
        }
      }
    }
  }

  // Fallback: check manifest / archive for embedded audio files even if no SMIL overlay linked them
  if (audioOrder.length === 0) {
    for (const item of manifestById.values()) {
      if (item.mediaType.startsWith('audio/') || isAudioPath(item.fullPath)) {
        const actual = accessor.findPathCaseInsensitive(item.fullPath);
        if (actual && !audioOrder.includes(actual)) {
          audioOrder.push(actual);
        }
      }
    }
  }
  if (audioOrder.length === 0) {
    const rawAudios = accessor.paths.filter(isAudioPath).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    );
    audioOrder.push(...rawAudios);
  }

  // Case A: EPUB with embedded audio (Media Overlays / audio chapters)
  if (audioOrder.length > 0) {
    const items: ParsedPackageItem[] = [];
    for (let idx = 0; idx < audioOrder.length; idx++) {
      const audioPath = audioOrder[idx];
      const audioFile = await accessor.readFile(audioPath);
      if (!audioFile) continue;
      const chapters = chaptersByAudio.get(audioPath);
      const partLabel =
        chapters && chapters.length === 1
          ? chapters[0].title
          : audioOrder.length > 1
            ? `${bookTitle} - Part ${idx + 1}`
            : bookTitle;

      items.push({
        file: audioFile,
        title: partLabel,
        artist: author,
        album: bookTitle,
        format: 'EPUB',
        playbackMode: 'audio',
        artworkUrl,
        chapters: chapters && chapters.length > 0 ? chapters : undefined,
        bookSections: idx === 0 && bookSections.length > 0 ? bookSections : undefined,
        seriesName: bookTitle,
        fingerprintHint: `${sourceFile.name}::${sourceFile.size}::${audioPath}`,
      });
    }
    if (items.length > 0) return items;
  }

  // Case B: Text-only EPUB (readable chapter sections + Read-Aloud narration via speechSynthesis where supported)
  if (bookSections.length === 0) {
    throw new Error('No readable chapters or audio found inside this EPUB.');
  }

  // Assign proportional reading timestamps (~155 WPM) so progress, seek, and chapters work uniformly
  let runningSec = 0;
  const chapters: TrackChapter[] = [];
  const timedSections: BookTextSection[] = bookSections.map((sec, idx) => {
    const words = sec.text.split(/\s+/).filter(Boolean).length;
    const estSec = Math.max(8, Math.round((words / 155) * 60));
    const startTime = runningSec;
    const endTime = runningSec + estSec;
    runningSec = endTime;
    chapters.push({
      id: `epub-chap-${idx + 1}`,
      title: sec.title,
      startTime,
      endTime,
    });
    return { ...sec, startTime, endTime };
  });

  return [
    {
      file: null,
      title: bookTitle,
      artist: author,
      album: bookTitle,
      format: 'EPUB',
      playbackMode: 'speech',
      artworkUrl,
      durationHint: Math.max(15, runningSec || Math.round((totalWords / 155) * 60)),
      chapters,
      bookSections: timedSections,
      seriesName: bookTitle,
      fingerprintHint: `${sourceFile.name}::${sourceFile.size}::epub-text`,
    },
  ];
}

async function parseDaisyArchive(
  accessor: ArchiveAccessor,
  sourceLabel: string,
  sizeHint: number
): Promise<ParsedPackageItem[]> {
  const nccPath = accessor.paths.find((p) => /(?:^|\/)ncc\.html?$/i.test(p));
  const opfPath = accessor.paths.find((p) => /\.opf$/i.test(p));

  let bookTitle = basenameNoExt(sourceLabel) || 'DAISY Audiobook';
  let author = 'DAISY Narrator';
  const artworkUrl = await findFallbackCoverUrl(accessor);

  const audioOrder: string[] = [];
  const chaptersByAudio = new Map<string, TrackChapter[]>();
  const bookSections: BookTextSection[] = [];
  const seenTextPaths = new Set<string>();

  const registerClip = async (
    audioPath: string,
    label: string,
    clipBegin: number,
    clipEnd?: number,
    textPath?: string
  ) => {
    const actualAudio = accessor.findPathCaseInsensitive(audioPath);
    if (!actualAudio) return;
    if (!audioOrder.includes(actualAudio)) {
      audioOrder.push(actualAudio);
    }
    const list = chaptersByAudio.get(actualAudio) ?? [];
    const duplicate = list.some((c) => Math.abs(c.startTime - clipBegin) < 0.35);
    if (!duplicate) {
      list.push({
        id: `daisy-ch-${list.length + 1}`,
        title: label || `Section ${list.length + 1}`,
        startTime: clipBegin,
        endTime: clipEnd,
      });
      chaptersByAudio.set(actualAudio, list);
    }
    if (textPath) {
      const actualText = accessor.findPathCaseInsensitive(textPath);
      if (actualText && !seenTextPaths.has(actualText)) {
        seenTextPaths.add(actualText);
        const raw = await accessor.readText(actualText);
        if (raw) {
          const parsed = extractReadableTextFromHtml(raw);
          if (parsed.text) {
            bookSections.push({
              id: `daisy-sec-${bookSections.length + 1}`,
              title: label || parsed.heading || `Section ${bookSections.length + 1}`,
              text: parsed.text,
            });
          }
        }
      }
    }
  };

  if (nccPath) {
    // DAISY 2.02
    const nccHtml = await accessor.readText(nccPath);
    if (nccHtml) {
      const nccDoc = new DOMParser().parseFromString(nccHtml, 'text/html');
      const titleMeta =
        nccDoc.querySelector('meta[name="dc:title" i]')?.getAttribute('content') ||
        nccDoc.querySelector('title')?.textContent?.trim();
      const creatorMeta =
        nccDoc.querySelector('meta[name="dc:creator" i]')?.getAttribute('content') ||
        nccDoc.querySelector('meta[name="ncc:narrator" i]')?.getAttribute('content');
      if (titleMeta) bookTitle = titleMeta;
      if (creatorMeta) author = creatorMeta;

      const navLinks = nccDoc.querySelectorAll('h1 a[href], h2 a[href], h3 a[href], h4 a[href], h5 a[href], h6 a[href]');
      for (let i = 0; i < navLinks.length; i++) {
        const link = navLinks[i];
        const href = link.getAttribute('href') || '';
        const label = link.textContent?.replace(/\s+/g, ' ').trim() || `Chapter ${i + 1}`;
        const smilTarget = resolveRelativePath(nccPath, href);
        if (!/\.smil$/i.test(smilTarget)) continue;
        const clips = await parseSmilAudioClips(accessor, smilTarget);
        for (const clip of clips) {
          await registerClip(clip.audioPath, label, clip.clipBegin, clip.clipEnd, clip.textPath);
        }
      }
    }
  } else if (opfPath) {
    // DAISY 3 (OPF + NCX + SMIL + optional DTBook XML)
    const opfText = await accessor.readText(opfPath);
    if (opfText) {
      const opfDoc = parseXmlOrHtml(opfText, true);
      bookTitle = firstTextByLocalName(opfDoc, ['title']) || bookTitle;
      author = firstTextByLocalName(opfDoc, ['creator']) || author;

      const manifestById = new Map<string, { fullPath: string; mediaType: string }>();
      for (const item of getElementsByLocalName(opfDoc, 'item')) {
        const id = item.getAttribute('id') || '';
        const href = item.getAttribute('href') || '';
        if (id && href) {
          manifestById.set(id, {
            fullPath: resolveRelativePath(opfPath, href),
            mediaType: item.getAttribute('media-type') || '',
          });
        }
      }

      const ncxLabelBySmil = new Map<string, string>();
      const ncxItem = Array.from(manifestById.values()).find((m) => /\.ncx$/i.test(m.fullPath));
      if (ncxItem) {
        const ncxText = await accessor.readText(ncxItem.fullPath);
        if (ncxText) {
          const ncxDoc = parseXmlOrHtml(ncxText, true);
          for (const navPoint of getElementsByLocalName(ncxDoc, 'navPoint')) {
            const label = firstTextByLocalName(navPoint, ['text']);
            const contentEl = getElementsByLocalName(navPoint, 'content')[0];
            const src = contentEl?.getAttribute('src') || '';
            if (label && src) {
              const target = resolveRelativePath(ncxItem.fullPath, src);
              if (!ncxLabelBySmil.has(target)) {
                ncxLabelBySmil.set(target, label);
              }
            }
          }
        }
      }

      const spineRefs = getElementsByLocalName(opfDoc, 'itemref')
        .map((r) => manifestById.get(r.getAttribute('idref') || '')?.fullPath)
        .filter((p): p is string => Boolean(p));

      const smilQueue =
        spineRefs.length > 0
          ? spineRefs.filter((p) => /\.smil$/i.test(p))
          : accessor.paths.filter((p) => /\.smil$/i.test(p));

      for (let i = 0; i < smilQueue.length; i++) {
        const smilPath = smilQueue[i];
        const clips = await parseSmilAudioClips(accessor, smilPath);
        const label = ncxLabelBySmil.get(smilPath) || `Part ${i + 1}`;
        for (const clip of clips) {
          await registerClip(clip.audioPath, label, clip.clipBegin, clip.clipEnd, clip.textPath);
        }
      }

      // Parse DTBook XML full text if included
      const dtbookXml = Array.from(manifestById.values()).find(
        (m) => m.mediaType === 'application/x-dtbook+xml' || /\.xml$/i.test(m.fullPath)
      );
      if (dtbookXml && bookSections.length === 0) {
        const rawXml = await accessor.readText(dtbookXml.fullPath);
        if (rawXml) {
          const parsed = extractReadableTextFromHtml(rawXml);
          if (parsed.text) {
            bookSections.push({
              id: 'dtbook-text',
              title: bookTitle,
              text: parsed.text,
            });
          }
        }
      }
    }
  }

  // Fallback: walk all SMIL files or raw audio files inside DAISY archive
  if (audioOrder.length === 0) {
    const smilFiles = accessor.paths
      .filter((p) => /\.smil$/i.test(p))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    for (let i = 0; i < smilFiles.length; i++) {
      const clips = await parseSmilAudioClips(accessor, smilFiles[i]);
      for (const clip of clips) {
        await registerClip(
          clip.audioPath,
          `Part ${i + 1}`,
          clip.clipBegin,
          clip.clipEnd,
          clip.textPath
        );
      }
    }
  }

  if (audioOrder.length === 0) {
    const rawAudios = accessor.paths
      .filter(isAudioPath)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    audioOrder.push(...rawAudios);
  }

  const items: ParsedPackageItem[] = [];
  for (let i = 0; i < audioOrder.length; i++) {
    const audioPath = audioOrder[i];
    const audioFile = await accessor.readFile(audioPath);
    if (!audioFile) continue;
    const chaps = chaptersByAudio.get(audioPath);
    if (chaps) chaps.sort((a, b) => a.startTime - b.startTime);

    const trackTitle =
      audioOrder.length === 1
        ? bookTitle
        : chaps && chaps.length === 1
          ? chaps[0].title
          : `${bookTitle} - Part ${String(i + 1).padStart(2, '0')}`;

    items.push({
      file: audioFile,
      title: trackTitle,
      artist: author,
      album: bookTitle,
      format: 'DAISY',
      playbackMode: 'audio',
      artworkUrl,
      chapters: chaps && chaps.length > 0 ? chaps : undefined,
      bookSections: i === 0 && bookSections.length > 0 ? bookSections : undefined,
      seriesName: bookTitle,
      fingerprintHint: `${sourceLabel}::${sizeHint}::${audioPath}`,
    });
  }

  // Fallback for text-only DAISY (e.g. DAISY DTBook XML without MP3 audio)
  if (items.length === 0 && bookSections.length > 0) {
    let runningSec = 0;
    const chapters: TrackChapter[] = [];
    const timedSections = bookSections.map((sec, idx) => {
      const words = sec.text.split(/\s+/).filter(Boolean).length;
      const estSec = Math.max(8, Math.round((words / 155) * 60));
      const startTime = runningSec;
      const endTime = runningSec + estSec;
      runningSec = endTime;
      chapters.push({
        id: `daisy-text-ch-${idx + 1}`,
        title: sec.title,
        startTime,
        endTime,
      });
      return { ...sec, startTime, endTime };
    });

    items.push({
      file: null,
      title: bookTitle,
      artist: author,
      album: bookTitle,
      format: 'DAISY',
      playbackMode: 'speech',
      artworkUrl,
      durationHint: Math.max(15, runningSec),
      chapters,
      bookSections: timedSections,
      seriesName: bookTitle,
      fingerprintHint: `${sourceLabel}::${sizeHint}::daisy-text`,
    });
  }

  return items;
}

export async function parseAudiobookPackages(files: File[]): Promise<ParsedPackageResult> {
  const items: ParsedPackageItem[] = [];
  const consumedFileNames = new Set<string>();
  const errors: string[] = [];

  // 1. Check ZIP-based packages (.epub, .daisy, .zip)
  for (const file of files) {
    const lowerName = file.name.toLowerCase();
    const isPackageZip =
      lowerName.endsWith('.epub') ||
      lowerName.endsWith('.daisy') ||
      lowerName.endsWith('.zip') ||
      file.type === 'application/epub+zip' ||
      file.type === 'application/zip';

    if (!isPackageZip) continue;
    consumedFileNames.add(file.name);

    let reader: ZipReader<Blob> | null = null;
    try {
      reader = new ZipReader(new BlobReader(file));
      const entries = await reader.getEntries();
      const accessor = createZipAccessor(entries);

      const hasContainerXml = Boolean(accessor.findPathCaseInsensitive('META-INF/container.xml'));
      const hasNcc = accessor.paths.some((p) => /(?:^|\/)ncc\.html?$/i.test(p));
      const hasSmil = accessor.paths.some((p) => /\.smil$/i.test(p));
      const hasOpf = accessor.paths.some((p) => /\.opf$/i.test(p));

      if (lowerName.endsWith('.epub') || hasContainerXml) {
        const epubItems = await parseEpubArchive(accessor, file);
        items.push(...epubItems);
      } else if (lowerName.endsWith('.daisy') || hasNcc || (hasOpf && hasSmil)) {
        const daisyItems = await parseDaisyArchive(accessor, file.name, file.size);
        if (daisyItems.length === 0) {
          errors.push(`"${file.name}" did not contain readable DAISY audio or text.`);
        } else {
          items.push(...daisyItems);
        }
      } else {
        // Generic ZIP of audio files + optional cover artwork
        const coverUrl = await findFallbackCoverUrl(accessor);
        const audioPaths = accessor.paths
          .filter(isAudioPath)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

        if (audioPaths.length === 0) {
          errors.push(`No supported audio, EPUB, or DAISY files found inside "${file.name}".`);
        } else {
          const albumGuess = basenameNoExt(file.name);
          for (const audioPath of audioPaths) {
            const unpacked = await accessor.readFile(audioPath);
            if (!unpacked) continue;
            const ext = unpacked.name.split('.').pop()?.toUpperCase() || 'AUDIO';
            items.push({
              file: unpacked,
              title: basenameNoExt(unpacked.name),
              artist: 'Audiobook',
              album: albumGuess || "Bill's Library",
              format: ext,
              playbackMode: 'audio',
              artworkUrl: coverUrl,
              seriesName: albumGuess,
              fingerprintHint: `${file.name}::${file.size}::${audioPath}`,
            });
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to unpack archive';
      errors.push(`${file.name}: ${msg}`);
    } finally {
      await reader?.close().catch(() => {});
    }
  }

  // 2. Check loose multi-file DAISY folder drops (ncc.html / *.opf / *.smil alongside audio files)
  const remaining = files.filter((f) => !consumedFileNames.has(f.name));
  const hasLooseDaisyDescriptor = remaining.some((f) =>
    /(?:^|\/)ncc\.html?$|\.(opf|smil|ncx)$/i.test(f.name)
  );

  if (hasLooseDaisyDescriptor) {
    try {
      const accessor = createLooseFilesAccessor(remaining);
      const totalSize = remaining.reduce((acc, f) => acc + f.size, 0);
      const rootLabel =
        remaining.find((f) => /(?:^|\/)ncc\.html?$/i.test(f.name))?.name ||
        remaining.find((f) => /\.opf$/i.test(f.name))?.name ||
        'DAISY Book';

      const looseItems = await parseDaisyArchive(accessor, rootLabel, totalSize);
      if (looseItems.length > 0) {
        items.push(...looseItems);
        for (const f of remaining) {
          consumedFileNames.add(f.name);
        }
      }
    } catch {
      // Fallback to normal audio import for unconsumed audio files
    }
  }

  return {
    items,
    consumedFileNames,
    errorMessage: errors.length > 0 ? errors.join(' · ') : undefined,
  };
}
