// A small made-up book in format v1, for tests. Nothing here comes from a real book.
import type { Book, Timings, VideoPart, Word } from "../../src/format/types.ts";

let i = 0;
const sentence = (id: string, text: string) => ({ id, words: text.split(" ").map((t, k): Word => ({ id: `${id}.w${k + 1}`, i: i++, t, norm: t.toLowerCase().replace(/[^a-z]/g, "") })) });

export function makeBook(): Book {
  i = 0;
  const ch1 = {
    id: "ch1", n: 1, title: "The Lamp", firstWord: 0, lastWord: 0,
    paragraphs: [
      { id: "ch1.p0", kind: "title" as const, sentences: [sentence("ch1.p0.s1", "The Lamp")] },
      { id: "ch1.p1", sentences: [sentence("ch1.p1.s1", "A lamp stood on the desk."), sentence("ch1.p1.s2", "It was green.")] },
      { id: "ch1.f1", kind: "figure" as const, sentences: [], figure: { src: "images/lamp-0a1b2c3d.png", alt: "A lamp" } },
      { id: "ch1.p2", sentences: [sentence("ch1.p2.s1", "Nobody had lit it for years.")] },
    ],
  };
  ch1.lastWord = i - 1;
  const ch2 = { id: "ch2", n: 2, title: "The Key", firstWord: i, lastWord: 0, paragraphs: [
    { id: "ch2.p0", kind: "title" as const, sentences: [sentence("ch2.p0.s1", "The Key")] },
    { id: "ch2.p1", sentences: [sentence("ch2.p1.s1", "The key was under the lamp.")] },
  ] };
  ch2.lastWord = i - 1;
  return {
    format: "book-library/1", bookId: "made-up", version: 1, title: "A Made-up Book", author: "Nobody", language: "en", access: "public",
    licence: { text: "Made up for tests", kind: "public-domain", ok: true, nonCommercial: false, shareAlike: false, noDerivatives: false, reason: "Public domain." },
    credits: { author: "Nobody", source: "tests" }, cover: { cloth: "bottle", emblem: "rays" },
    source: { kind: "pdf", url: "tests", license: "none" }, wordCount: i,
    narrations: [{ id: "voice", label: "Voice", kind: "tts", computerGenerated: true, credit: "Made up", timings: "narrations/voice/timings.json", default: true }],
    chapters: [ch1, ch2],
  };
}

/** Every word half a second long, one file per chapter. */
export function makeTimings(book: Book): Timings {
  const audio = book.chapters.map((c) => ({ file: `narrations/voice/audio/${c.id}-00000000.mp3`, chapterId: c.id, duration: (c.lastWord - c.firstWord + 1) * 0.5 }));
  const words = book.chapters.flatMap((c, f) => c.paragraphs.flatMap((p) => p.sentences.flatMap((s) => s.words)).map((w) => ({ i: w.i, id: w.id, f, s: (w.i - c.firstWord) * 0.5, e: (w.i - c.firstWord) * 0.5 + 0.4, conf: "aligned" as const })));
  return { format: "book-library/1", bookId: book.bookId, bookVersion: book.version, narration: "voice", method: "made-up", audio, words };
}

export const part = (id: string, audio: string, start: number, end: number): VideoPart => ({
  id, chapterId: id.split("-")[0], index: 1, narration: "voice", audio, clip: { start, end }, firstWord: "ch1.p0.s1.w1", lastWord: "ch1.p0.s1.w2",
  video: `videos/${id}/video-00000000.mp4`, captions: `videos/${id}/captions-00000000.vtt`, sync: `videos/${id}/sync.json`,
});
