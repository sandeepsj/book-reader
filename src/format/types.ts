// Format v1 of a finished book. The JSON Schemas in ./schemas are the contract; these types mirror them.
//
// One rule for every path: a path inside a book's JSON is relative to that book's folder (`books/<id>/`),
// and a path in books.json is relative to the library's base. So a reader builds every URL as
//   <base>/books.json
//   <base>/books/<id>/<path from the book's JSON>
// with no server logic.

export const FORMAT = "book-library/1" as const;
export type Format = typeof FORMAT;

export type Access = "public" | "private";

export const BOOK_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const NARRATION_ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const PART_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const WORD_ID_RE = /^ch[1-9]\d*\.p(0|[1-9]\d*)\.s[1-9]\d*\.w[1-9]\d*$/;

// ---------------------------------------------------------------- licence and credits

export type LicenceKind = "public-domain" | "creative-commons" | "restricted" | "unknown";

export interface Licence {
  /** The licence as written by the source, verbatim. */
  text: string;
  kind: LicenceKind;
  /** e.g. "CC BY-NC-SA 4.0" */
  name?: string;
  /** May this book be put on a public backend at all? (also needs access: public) */
  ok: boolean;
  nonCommercial: boolean;
  shareAlike: boolean;
  noDerivatives: boolean;
  /** One plain sentence: why ok is what it is. */
  reason: string;
  /** When ok only because a person allowed it: who and why. */
  allowedBy?: string;
}

export interface Credits {
  author: string;
  /** Where the text came from: a URL or the edition of the file. */
  source: string;
  /** Credit for a transcription with its own licence. */
  transcription?: string;
  retrievedAt?: string;
}

export type Cloth = "prussian" | "oxblood" | "bottle" | "aubergine";
export type Emblem = "orbits" | "rays" | "diamond";
export interface Cover {
  cloth: Cloth;
  emblem: Emblem;
}

// ---------------------------------------------------------------- narrations

export interface NarrationRef {
  id: string;
  label: string;
  kind: "human" | "tts";
  voice?: string;
  reader?: string;
  /** For computer-generated narration: the engine and its licence. */
  engine?: string;
  /** True when the audio is computer generated. Shown to readers. */
  computerGenerated: boolean;
  /** Who made the recording, in words. */
  credit: string;
  /** Licence of the recording, when it has its own. */
  licence?: string;
  /** Where the recording came from (e.g. a LibriVox page). */
  url?: string;
  default?: boolean;
  /** Path of this narration's timings.json, relative to the book folder. */
  timings: string;
}

export interface AudioFile {
  /** Path relative to the book folder, e.g. "narrations/librivox/audio/ch1-3f9a2c1e.mp3". */
  file: string;
  chapterId: string;
  duration: number;
  sourceUrl?: string;
}

export interface WordTiming {
  i: number;
  id: string;
  /** Index into audio[]. */
  f: number;
  s: number;
  e: number;
  conf: "aligned" | "interpolated";
}

export interface Timings {
  format: Format;
  bookId: string;
  bookVersion: number;
  narration: string;
  method: string;
  audio: AudioFile[];
  words: WordTiming[];
  stats?: { aligned?: number; interpolated?: number; alignedRatio?: number };
}

// ---------------------------------------------------------------- the book text (as in smart-reader, media paths changed)

export interface Word { id: string; i: number; t: string; norm: string; em?: boolean }
export interface Sentence { id: string; words: Word[] }
export type ParagraphKind = "title" | "text" | "heading" | "quote" | "figure" | "note" | "table";
/** src is a path relative to the book folder, e.g. "images/p3b-1a2b3c4d.jpg". */
export interface Figure { src: string; alt: string; caption?: string; width?: number; height?: number }
export interface NoteMark { n: string; after: string; note: string }
export interface InlinePicture { after: string | null; src: string; width?: number; height?: number; display?: boolean }
export interface MathRange { from: string; to: string; tex: string; display?: boolean; src?: string }
export interface Paragraph {
  id: string;
  kind?: ParagraphKind;
  sentences: Sentence[];
  level?: number;
  cont?: boolean;
  figure?: Figure;
  note?: { n: string; ref?: string; text?: string };
  marks?: NoteMark[];
  table?: { rows: string[][]; head?: number; caption?: string };
  math?: MathRange[];
  unread?: boolean;
  pics?: InlinePicture[];
}
export interface Part { id: string; n: number; title: string; firstChapter: number; lastChapter: number }
export interface Chapter { id: string; n: number; title: string; firstWord: number; lastWord: number; paragraphs: Paragraph[] }
export type ChapterSummary = Omit<Chapter, "paragraphs">;

export interface Source {
  kind: "gutenberg" | "marxists" | "pdf";
  gutenbergId?: number;
  url: string;
  license: string;
  retrievedAt?: string;
  transcription?: string;
}

/** books/<id>/book.json: everything about one book. */
export interface Book {
  format: Format;
  bookId: string;
  /** Bumps whenever the word list changes; word ids are fixed per (bookId, version). */
  version: number;
  title: string;
  author: string;
  language: string;
  access: Access;
  licence: Licence;
  credits: Credits;
  cover: Cover;
  source: Source;
  wordCount: number;
  narrations: NarrationRef[];
  /** Path of videos/index.json when the book has videos. */
  videos?: string;
  parts?: Part[];
  chapters: Chapter[];
}

/** books/<id>/summary.json: book.json without the text, small enough to load first. */
export interface BookSummary extends Omit<Book, "chapters" | "source"> {
  chapters: ChapterSummary[];
  updatedAt: string;
}

/** One entry of books.json. */
export interface BookEntry {
  id: string;
  title: string;
  author: string;
  language: string;
  version: number;
  access: Access;
  cover: Cover;
  licence: Pick<Licence, "kind" | "name" | "ok" | "nonCommercial" | "shareAlike" | "noDerivatives" | "reason">;
  wordCount: number;
  chapterCount: number;
  narrations: { id: string; label: string; computerGenerated: boolean; default?: boolean }[];
  hasVideos: boolean;
  /** Paths relative to the library base. */
  book: string;
  summary: string;
  updatedAt: string;
}

/** books.json: the list of books in a library. */
export interface Library {
  format: Format;
  updatedAt: string;
  books: BookEntry[];
}

// ---------------------------------------------------------------- videos

export interface VideoPart {
  id: string;
  chapterId: string;
  /** Order of this part within its chapter, from 1. */
  index: number;
  /** The narration whose chapter audio plays alongside the (silent) video. */
  narration: string;
  /** The chapter audio file, relative to the book folder. */
  audio: string;
  /** Where the video sits in the chapter audio, in seconds. Frame 0 = clip.start. */
  clip: { start: number; end: number };
  speech?: { start: number; end: number };
  from?: string;
  to?: string;
  /** Word ids of the first and last word spoken in this part. */
  firstWord: string;
  lastWord: string;
  words?: number;
  title?: string;
  gist?: string;
  /** Paths relative to the book folder. */
  video: string;
  captions: string;
  sync: string;
}

/** books/<id>/videos/index.json: the ready parts, in reading order. */
export interface VideoIndex {
  format: Format;
  bookId: string;
  bookVersion: number;
  video: { width: number; height: number; fps: number; audio: false };
  parts: VideoPart[];
}

// ---------------------------------------------------------------- manifest

export interface ManifestFile {
  /** Relative to the book folder. */
  path: string;
  size: number;
  sha256: string;
  contentType: string;
}

/** books/<id>/manifest.json: every file of the book except the manifest itself. */
export interface Manifest {
  format: Format;
  bookId: string;
  access: Access;
  updatedAt: string;
  files: ManifestFile[];
}

/** May this book go to a public backend? Both conditions, always. */
export function publishable(b: { access: Access; licence: { ok: boolean } }): boolean {
  return b.access === "public" && b.licence.ok === true;
}
