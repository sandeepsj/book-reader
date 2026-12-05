import { describe, expect, it } from "vitest";
import { BookIndex } from "../src/lib/bookIndex.ts";
import { cleanSessionUrl, discussText, freshSessionUrl, passageAround, passageFromCaptions } from "../src/lib/claudeLink.ts";
import { pickLibrary } from "../src/lib/config.ts";
import { paragraphAnchors } from "../src/lib/figures.ts";
import { chapterIdOf, isWordId, parseId, sentenceIdOf } from "../src/lib/ids.ts";
import { Library } from "../src/lib/library.ts";
import { bookPages, pageLine, pageOfWord } from "../src/lib/pages.ts";
import { pageCount, pageOf } from "../src/lib/paging.ts";
import { fmtClock, fmtLeft } from "../src/lib/seek.ts";
import { buildTimingIndex, lastStartAtOrBefore, wordAtTime } from "../src/lib/timing.ts";
import { bookTotals, fmtDuration, totalsLine } from "../src/lib/totals.ts";
import { ago, licenceLabel, placeSentence, readFraction, safeHttpUrl } from "../src/lib/words.ts";
import { clothOf } from "../src/theme/cover.ts";
import { anchorY, lineOf, scrollTarget } from "../src/reader/focus.ts";
import { makeBook, makeTimings } from "./fixtures/book.ts";

describe("word ids", () => {
  it("parses every level", () => {
    expect(parseId("ch3")).toEqual({ level: "chapter", c: 3 });
    expect(parseId("ch3.p0.s1.w4")).toEqual({ level: "word", c: 3, p: 0, s: 1, w: 4 });
    expect(parseId("ch0")).toBeNull();
    expect(isWordId("ch1.p0.s1.w1")).toBe(true);
    expect(isWordId("ch1.p0.s1")).toBe(false);
    expect(chapterIdOf("ch12.p3.s1.w2")).toBe("ch12");
    expect(sentenceIdOf("ch1.p2.s3.w4")).toBe("ch1.p2.s3");
  });
});

describe("sync: which word is spoken at a time", () => {
  const book = makeBook(), ti = buildTimingIndex(makeTimings(book));
  it("finds the last word starting at or before the time", () => {
    const f = ti.fileForChapter("ch1")!;
    expect(wordAtTime(f, 0)!.i).toBe(0);
    expect(wordAtTime(f, 0.49)!.i).toBe(0);
    expect(wordAtTime(f, 0.5)!.i).toBe(1);
    expect(wordAtTime(f, 0.95)!.i).toBe(1); // between words: keeps the word before, no flicker
    expect(wordAtTime(f, 999)!.i).toBe(book.chapters[0].lastWord);
    expect(wordAtTime(f, -1)).toBeNull();
  });
  it("keeps chapters apart: each file has only its own words", () => {
    const f2 = ti.fileForChapter("ch2")!;
    expect(wordAtTime(f2, 0)!.i).toBe(book.chapters[1].firstWord);
    expect(ti.byIndex.get(book.chapters[1].firstWord)!.s).toBe(0);
    expect(ti.fileForChapter("ch9")).toBeUndefined();
  });
  it("binary search edges", () => {
    expect(lastStartAtOrBefore([], 1)).toBe(-1);
    expect(lastStartAtOrBefore([1, 2, 3], 0.5)).toBe(-1);
    expect(lastStartAtOrBefore([1, 2, 3], 2)).toBe(1);
  });
});

describe("book index and figures", () => {
  const book = makeBook(), bi = new BookIndex(book);
  it("looks words up both ways", () => {
    expect(bi.indexOf("ch1.p1.s1.w1")).toBe(2);
    expect(bi.word(2)!.t).toBe("A");
    expect(bi.chapterIdxOfWord(book.chapters[1].firstWord)).toBe(1);
    expect(bi.rangeOf("ch1")).toEqual({ first: 0, last: book.chapters[0].lastWord });
    expect(bi.indexOf("ch9.p1.s1.w1")).toBeUndefined();
  });
  it("a picture is reached at the first word after it", () => {
    const a = paragraphAnchors(book).get("ch1.f1")!;
    expect(a.edge).toBe("start");
    expect(bi.word(a.wordI)!.t).toBe("Nobody");
  });
});

describe("pages, clocks and totals", () => {
  it("300 words to a page", () => {
    expect(bookPages(27398)).toBe(91);
    expect(pageOfWord(0, 27398)).toBe(1);
    expect(pageOfWord(300, 27398)).toBe(2);
    expect(pageOfWord(10 ** 9, 27398)).toBe(91);
    expect(pageLine(600, 27398)).toBe("Page 3 of 91");
  });
  it("page geometry of the paged view", () => {
    expect(pageOf(0, 300, 56)).toBe(0);
    expect(pageOf(356, 300, 56)).toBe(1);
    expect(pageCount(300, 300, 56)).toBe(1);
    expect(pageCount(656, 300, 56)).toBe(2);
  });
  it("clock text", () => {
    expect(fmtClock(192)).toBe("3:12");
    expect(fmtClock(3725)).toBe("1:02:05");
    expect(fmtClock(NaN)).toBe("0:00");
    expect(fmtLeft(10, 70)).toBe("−1:00");
  });
  it("book totals", () => {
    const t = bookTotals([{ id: "ch1", words: 3000 }, { id: "ch2", words: 3000 }], new Map([["ch1", 1200], ["ch2", 1500]]), false);
    expect(totalsLine(t)).toBe("2 chapters · ~20 pages · 45 min of audio");
    expect(totalsLine(bookTotals([{ id: "ch1", words: 300 }], new Map(), false))).toBe("1 chapter · ~1 page");
    expect(fmtDuration(44100)).toBe("12 h 15 min");
  });
});

describe("the library: one base URL, read only", () => {
  const lib = new Library("https://lib.example/base/");
  it("builds every URL from the base", () => {
    expect(lib.url("books.json")).toBe("https://lib.example/base/books.json");
    expect(lib.bookUrl("relativity", "narrations/librivox/audio/ch1-e005d385.mp3")).toBe("https://lib.example/base/books/relativity/narrations/librivox/audio/ch1-e005d385.mp3");
  });
  it("refuses a path that would leave the library", () => {
    expect(() => lib.bookUrl("x", "../other/book.json")).toThrow();
    expect(() => lib.bookUrl("x", "https://elsewhere.example/a.mp3")).toThrow();
    expect(() => lib.bookUrl("x", "/etc/passwd")).toThrow();
  });
  it("the ?library= override only ever points at this computer", () => {
    const cloud = "https://lib.example";
    expect(pickLibrary(cloud, null)).toBe(cloud);
    expect(pickLibrary(cloud, "http://127.0.0.1:4321")).toBe("http://127.0.0.1:4321");
    expect(pickLibrary(cloud, "http://localhost:4321/")).toBe("http://localhost:4321");
    expect(pickLibrary(cloud, "https://evil.example")).toBe(cloud);
    expect(pickLibrary(cloud, "javascript:alert(1)")).toBe(cloud);
    expect(pickLibrary(cloud, "http://127.0.0.1.evil.example")).toBe(cloud);
  });
});

describe("words for people", () => {
  it("says where you are", () => {
    const now = Date.parse("2026-11-26T12:00:00Z");
    expect(placeSentence(null, 27398, now)).toBe("Not started yet.");
    expect(placeSentence({ wordId: "x", wordIndex: 600, bookVersion: 1, updatedAt: "2026-11-26T09:00:00Z" }, 27398, now)).toBe("Last read 3 h ago, on page 3 of 91.");
    expect(ago("2026-11-26T11:59:50Z", now)).toBe("just now");
    expect(readFraction(null, 100)).toBe(0);
    expect(readFraction({ wordId: "x", wordIndex: 99, bookVersion: 1, updatedAt: "" }, 100)).toBe(1);
  });
  it("gives the licence as the library names it", () => {
    expect(licenceLabel({ kind: "creative-commons", name: "CC BY-NC-SA 4.0" })).toBe("CC BY-NC-SA 4.0");
    expect(licenceLabel({ kind: "public-domain" })).toBe("Public domain");
  });
  it("links only web addresses", () => {
    expect(safeHttpUrl("https://www.gutenberg.org/ebooks/30155")).toBe("https://www.gutenberg.org/ebooks/30155");
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("a printed edition")).toBeNull();
  });
  it("the ribbon is gilt on oxblood cloth, oxblood elsewhere", () => {
    expect(clothOf({ cloth: "oxblood", emblem: "rays" }).ribbon).toBe("gilt");
    expect(clothOf({ cloth: "bottle", emblem: "rays" }).ribbon).toBe("oxblood");
  });
});

describe("Ask", () => {
  const book = makeBook();
  it("takes the paragraph being read, and the one before it first", () => {
    const i = new BookIndex(book).indexOf("ch1.p2.s1.w1")!;
    expect(passageAround(book.chapters[0], i, 40)).toBe("Nobody had lit it for years.");
    expect(passageAround(book.chapters[0], i, 72)).toBe("A lamp stood on the desk. It was green.\n\nNobody had lit it for years.");
  });
  const place = { title: "A Made-up Book", author: "Nobody", bookId: "made-up", chapterN: 1, chapterTitle: "The Lamp", wordId: "ch1.p2.s1.w1", passage: "A lamp stood on the desk.", isPrivate: false };
  it("says the book, the chapter, the word and the passage, and points at the connector", () => {
    const t = discussText(place);
    expect(t).toContain('"A Made-up Book" by Nobody (bookId made-up), chapter 1: "The Lamp", at word ch1.p2.s1.w1:');
    expect(t).toContain("\n\nA lamp stood on the desk.\n\n");
    expect(t).toContain('book-library connector: call get_context with bookId "made-up" and wordId "ch1.p2.s1.w1". Pass have with the chapters you already got from it (as "made-up/ch<n>")');
    expect(t).toContain("search the web");
    expect(t).not.toContain("reveal"); // the books are non-fiction: knowing what comes later is fine (the user, 2026-12-05)
  });
  it("leaves the connector out for a private book", () => {
    const t = discussText({ ...place, isPrivate: true });
    expect(t).not.toContain("connector");
    expect(t).not.toContain("get_context");
    expect(t).toContain("A lamp stood on the desk.");
  });
  it("opens a fresh Claude Code session with the text typed in", () => {
    const url = freshSessionUrl("a & b?");
    expect(url).toBe("https://claude.ai/code?prompt=a%20%26%20b%3F");
  });
  it("keeps only Claude Code session addresses", () => {
    expect(cleanSessionUrl(" https://claude.ai/code/session_01AbC ")).toBe("https://claude.ai/code/session_01AbC");
    expect(cleanSessionUrl("https://claude.ai/code/session_01AbC?x=1#y")).toBe("https://claude.ai/code/session_01AbC");
    for (const bad of ["http://claude.ai/code/session_1", "https://claude.ai.evil.com/code/session_1", "https://evil.com/code/session_1",
      "javascript:alert(1)", "https://claude.ai/new", "https://claude.ai/code", "https://claude.ai/code/", "https://x@claude.ai/code/session_1",
      "https://claude.ai:8443/code/session_1", "https://claude.ai/code/../new", "not a link", ""]) expect(cleanSessionUrl(bad), bad).toBeNull();
  });
  it("takes the words just heard from the captions, without the word times", () => {
    const vtt = "WEBVTT\n\n00:00:00.750 --> 00:00:02.725\nPart <00:00:01.000>I: <00:00:01.375>Commodities\n\n00:00:04.775 --> 00:00:06.500\nChapter <00:00:05.100>One\n\n00:01:04.000 --> 00:01:06.000\nLater on.\n";
    expect(passageFromCaptions(vtt, 5)).toBe("Part I: Commodities Chapter One");
    expect(passageFromCaptions(vtt, 2)).toBe("Part I: Commodities");
    expect(passageFromCaptions(vtt, 70)).toBe("Part I: Commodities Chapter One Later on.");
    expect(passageFromCaptions(vtt, 70, 21)).toBe("…Chapter One Later on.");
    expect(passageFromCaptions(vtt, 70, 20)).toBe("…One Later on.");
    expect(passageFromCaptions("", 5)).toBe("");
  });
});

describe("focus view: the line being read", () => {
  // three lines of text, 30 px apart: 3 words, 4 words, 2 words
  const centres = [100, 100, 100, 130, 130, 131, 130, 160, 160];
  it("finds the words that share the current word's line", () => {
    expect(lineOf(centres, 0, 8)).toEqual({ first: 0, last: 2 });
    expect(lineOf(centres, 4, 8)).toEqual({ first: 3, last: 6 });
    expect(lineOf(centres, 8, 8)).toEqual({ first: 7, last: 8 });
    expect(lineOf([50], 0, 8)).toEqual({ first: 0, last: 0 });
  });
  it("does not reach into the next line, however short the line", () => {
    expect(lineOf([100, 130, 160], 1, 8)).toEqual({ first: 1, last: 1 });
  });
  it("keeps the line at a fixed share of the reading area", () => {
    expect(anchorY(100, 700)).toBe(328); // 38% of the way from the top bar to the player bar
    expect(anchorY(100, 50)).toBe(100); // no room: just under the top bar
    expect(scrollTarget(358, 1000, 328)).toBe(1030); // the line is 30 px low: scroll 30 px
    expect(scrollTarget(328, 1000, 328)).toBe(1000); // already there
    expect(scrollTarget(100, 0, 328)).toBe(0); // can't scroll above the top
  });
});
