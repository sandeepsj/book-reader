import { describe, expect, it } from "vitest";
import { continues, partAt, partForTime, videoTarget } from "../src/watch/sync.ts";
import { part } from "./fixtures/book.ts";

const A = "narrations/voice/audio/ch1-00000000.mp3", B = "narrations/voice/audio/ch2-00000000.mp3";
const parts = [part("ch1-v01", A, 0, 130), part("ch2-v01", B, 0, 77.4), part("ch2-v02", B, 77.4, 214.9), part("ch2-v03", B, 300, 420)];

describe("watch: the picture follows the narration", () => {
  it("finds the video for an audio time (clips are half-open)", () => {
    expect(partAt(parts, A, 0)).toBe(0);
    expect(partAt(parts, B, 77.39)).toBe(1);
    expect(partAt(parts, B, 77.4)).toBe(2);
    expect(partAt(parts, B, 250)).toBe(-1); // a stretch with no video
    expect(partAt(parts, "other.mp3", 1)).toBe(-1);
  });
  it("knows when the next video carries straight on in the same audio", () => {
    expect(continues(parts[1], parts[2])).toBe(true);
    expect(continues(parts[2], parts[3])).toBe(false); // a gap: the sound has to jump
    expect(continues(parts[0], parts[1])).toBe(false); // another chapter's audio
  });
  it("seeks the video only when it has drifted", () => {
    expect(videoTarget(parts[2], 100, 22.5)).toEqual({ time: 100 - 77.4, seek: false });
    expect(videoTarget(parts[2], 100, 20).seek).toBe(true);
    expect(videoTarget(parts[2], 50, 0).time).toBe(0); // before the clip: its first frame
    expect(videoTarget(parts[2], 999, 0).time).toBeCloseTo(214.9 - 77.4); // after it: its last
  });
  it("opens at the saved place: its video, else the next one, else the first", () => {
    expect(partForTime(parts, B, 100)).toBe(2);
    expect(partForTime(parts, B, 250)).toBe(3);
    expect(partForTime(parts, B, 999)).toBe(1);
    expect(partForTime(parts, "other.mp3", 5)).toBe(0);
  });
});
