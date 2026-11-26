// Page numbers for a book that has no printed pages: a page is WORDS_PER_PAGE words, counted over the whole book.
// Every surface (reader, TV) uses these, so "Page 124 of 366" means the same place everywhere.

export const WORDS_PER_PAGE = 300;

/** Pages in a book of `wordCount` words (at least 1). */
export function bookPages(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / WORDS_PER_PAGE));
}

/** The page (1-based) of the word with global index `i`. */
export function pageOfWord(i: number, wordCount: number): number {
  return Math.max(1, Math.min(bookPages(wordCount), Math.floor(Math.max(0, i) / WORDS_PER_PAGE) + 1));
}

/** "Page 124 of 366". */
export function pageLine(i: number, wordCount: number): string {
  return `Page ${pageOfWord(i, wordCount).toLocaleString("en")} of ${bookPages(wordCount).toLocaleString("en")}`;
}
