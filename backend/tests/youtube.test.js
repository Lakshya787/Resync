import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  YOUTUBE_VIDEO_ID_REGEX,
  canonicalYoutubeUrl,
  extractYoutubeVideoId,
} from "../src/utils/youtube.js";

describe("youtube URL & video ID validation", () => {
  const VALID_ID = "dQw4w9WgXcQ";

  it("accepts valid 11-char IDs and official YouTube/youtu.be URL formats", () => {
    assert.equal(YOUTUBE_VIDEO_ID_REGEX.test(VALID_ID), true);
    assert.equal(extractYoutubeVideoId(VALID_ID), VALID_ID);
    assert.equal(extractYoutubeVideoId(`  https://www.youtube.com/watch?v=${VALID_ID}  `), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://youtube.com/watch?v=${VALID_ID}&t=120s`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://m.youtube.com/watch?v=${VALID_ID}`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://music.youtube.com/watch?v=${VALID_ID}`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://www.youtube.com/embed/${VALID_ID}`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://www.youtube.com/shorts/${VALID_ID}`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://www.youtube.com/v/${VALID_ID}`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`https://youtu.be/${VALID_ID}?si=abc`), VALID_ID);
    assert.equal(extractYoutubeVideoId(`http://www.youtu.be/${VALID_ID}`), VALID_ID);
  });

  it("rejects spoofed hostnames, XSS URIs, non-http protocols, malformed IDs, and overlong URLs", () => {
    const invalidInputs = [
      null,
      undefined,
      123,
      "",
      "   ",
      "short",
      "toolong123456",
      "bad$chars!1",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      `ftp://www.youtube.com/watch?v=${VALID_ID}`,
      `https://youtube.com.evil.com/watch?v=${VALID_ID}`,
      `https://notyoutu.be/${VALID_ID}`,
      `https://evil.com/watch?v=${VALID_ID}`,
      `https://www.youtube.com/channel/${VALID_ID}`,
      `https://www.youtube.com/watch?v=${VALID_ID}&pad=${"a".repeat(500)}`,
    ];

    for (const input of invalidInputs) {
      assert.equal(extractYoutubeVideoId(input), null, `Expected null for ${String(input)}`);
    }
  });

  it("canonicalYoutubeUrl builds https watch URLs only for valid 11-char IDs", () => {
    assert.equal(canonicalYoutubeUrl(VALID_ID), `https://www.youtube.com/watch?v=${VALID_ID}`);
    assert.equal(canonicalYoutubeUrl("bad"), null);
    assert.equal(canonicalYoutubeUrl(null), null);
    assert.equal(canonicalYoutubeUrl("javascript:1"), null);
  });
});
