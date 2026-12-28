import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  countWords,
  isSupportedCaptionFile,
  parseCaptionText,
} from "../../frontend/src/utils/captions.js";

describe("captions parser & fallback helpers", () => {
  it("accepts only supported caption file extensions", () => {
    assert.equal(isSupportedCaptionFile("lecture.vtt"), true);
    assert.equal(isSupportedCaptionFile("subtitles.SRT"), true);
    assert.equal(isSupportedCaptionFile("captions.sbv"), true);
    assert.equal(isSupportedCaptionFile("notes.txt"), true);
    assert.equal(isSupportedCaptionFile("malware.html"), false);
    assert.equal(isSupportedCaptionFile("video.mp4"), false);
    assert.equal(isSupportedCaptionFile(null), false);
  });

  it("parses WebVTT captions, stripping metadata, timestamps, inline tags, and rolling duplicates", () => {
    const vtt = `\uFEFFWEBVTT
Kind: captions
Language: en

NOTE Ignored comment block

00:00:01.000 --> 00:00:03.500 align:start position:0%
Welcome<00:00:01.500><c> to the lecture</c>

00:00:03.500 --> 00:00:06.000
Welcome to the lecture
Today we cover React &amp; Node.js
`;
    assert.equal(
      parseCaptionText(vtt),
      "Welcome to the lecture Today we cover React & Node.js"
    );
  });

  it("parses SRT and SBV cues and strips ASS override braces cleanly", () => {
    const srt = `1
00:00:00,500 --> 00:00:02,000
{\\an8}<i>First</i> subtitle line.

2
00:00:02,500 --> 00:00:05,000
Second &quot;quoted&quot; line here.`;
    assert.equal(parseCaptionText(srt), 'First subtitle line. Second "quoted" line here.');

    const sbv = `0:00:01.000,0:00:03.200
SBV line one

0:00:03.500,0:00:06.000
SBV line two`;
    assert.equal(parseCaptionText(sbv), "SBV line one SBV line two");
  });

  it("preserves plain pasted transcripts including numbers and comparisons", () => {
    const plain = "1. Compare x < y and y > z before deploying.\nStep 2 explains cookies.";
    const parsed = parseCaptionText(plain);
    assert.equal(parsed.includes("x < y and y > z"), true);
    assert.equal(countWords(parsed), 15);
  });
});
