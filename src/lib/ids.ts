// Word-ID helpers (contracts/word-ids.md).
export const WORD_ID_RE = /^ch[1-9]\d*\.p(0|[1-9]\d*)\.s[1-9]\d*\.w[1-9]\d*$/;
const ANY_ID_RE = /^ch([1-9]\d*)(?:\.p(0|[1-9]\d*)(?:\.s([1-9]\d*)(?:\.w([1-9]\d*))?)?)?$/;

export type IdLevel = "chapter" | "paragraph" | "sentence" | "word";
export interface ParsedId { level: IdLevel; c: number; p?: number; s?: number; w?: number }

/** Parse any container or word ID (ch3, ch3.p0, ch3.p2.s1, ch3.p2.s1.w4). Returns null if invalid. */
export function parseId(id: string): ParsedId | null {
  const m = ANY_ID_RE.exec(id.trim());
  if (!m) return null;
  const [, c, p, s, w] = m;
  if (w !== undefined) return { level: "word", c: +c, p: +p, s: +s, w: +w };
  if (s !== undefined) return { level: "sentence", c: +c, p: +p, s: +s };
  if (p !== undefined) return { level: "paragraph", c: +c, p: +p };
  return { level: "chapter", c: +c };
}

export const isWordId = (id: string): boolean => WORD_ID_RE.test(id);

export function chapterIdOf(id: string): string | null {
  const m = /^(ch[1-9]\d*)(\.|$)/.exec(id);
  return m ? m[1] : null;
}

export function sentenceIdOf(wordId: string): string | null {
  const m = /^(ch[1-9]\d*\.p(?:0|[1-9]\d*)\.s[1-9]\d*)\.w[1-9]\d*$/.exec(wordId);
  return m ? m[1] : null;
}
