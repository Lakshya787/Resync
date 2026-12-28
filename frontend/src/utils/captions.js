export const MAX_CAPTION_FILE_BYTES = 2 * 1024 * 1024;
export const MIN_TRANSCRIPT_WORDS = 10;
export const SUPPORTED_CAPTION_EXTENSIONS = [".txt", ".srt", ".vtt", ".sbv"];

const TIMESTAMP_ARROW_RE =
  /^\s*(?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}\s*-->\s*(?:\d{1,2}:)?\d{2}:\d{2}[.,]\d{3}/;
const SBV_TIMESTAMP_RE = /^\s*\d{1,2}:\d{2}:\d{2}\.\d{3},\d{1,2}:\d{2}:\d{2}\.\d{3}\s*$/;
const CUE_INDEX_RE = /^\s*\d+\s*$/;
const VTT_META_RE = /^(?:Kind|Language|Title|Style)\s*:/i;

const decodeEntities = (text) =>
  text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

const stripMarkupTags = (line) =>
  decodeEntities(
    line
      .replace(/<(?:\/?[a-zA-Z][a-zA-Z0-9.:_-]*(?:\s+[^>]*)?|\d{1,2}:\d{2}:\d{2}[.,]\d{3})>/g, " ")
      .replace(/\{\\[^}]{1,80}\}/g, "")
  );

export const isSupportedCaptionFile = (filename) => {
  if (typeof filename !== "string") return false;
  const lower = filename.trim().toLowerCase();
  return SUPPORTED_CAPTION_EXTENSIONS.some((ext) => lower.endsWith(ext));
};

export const countWords = (text) => {
  if (typeof text !== "string") return 0;
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

export const parseCaptionText = (rawText) => {
  if (typeof rawText !== "string") return "";

  const normalized = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!normalized) return "";

  const lines = normalized.split("\n");
  const isVtt = /^\s*WEBVTT(?:\s|$)/i.test(lines[0]);
  const hasTimestamps = lines.some(
    (line) => TIMESTAMP_ARROW_RE.test(line) || SBV_TIMESTAMP_RE.test(line)
  );

  // Plain pasted/uploaded text without caption headers or cue timestamps
  if (!isVtt && !hasTimestamps) {
    return stripMarkupTags(normalized)
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const outLines = [];
  let inMetadataHeader = isVtt;
  let skipBlock = false;
  let prevCleaned = "";

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (i === 0 && isVtt) {
      continue;
    }

    if (inMetadataHeader) {
      if (!trimmed) {
        inMetadataHeader = false;
        continue;
      }
      if (VTT_META_RE.test(trimmed)) {
        continue;
      }
      inMetadataHeader = false;
    }

    if (!trimmed) {
      skipBlock = false;
      continue;
    }

    if (skipBlock) {
      continue;
    }

    if (
      isVtt &&
      /^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(trimmed)
    ) {
      skipBlock = true;
      continue;
    }

    if (TIMESTAMP_ARROW_RE.test(trimmed) || SBV_TIMESTAMP_RE.test(trimmed)) {
      continue;
    }

    const nextTrimmed = lines[i + 1]?.trim() || "";
    if (
      CUE_INDEX_RE.test(trimmed) &&
      (TIMESTAMP_ARROW_RE.test(nextTrimmed) || SBV_TIMESTAMP_RE.test(nextTrimmed))
    ) {
      continue;
    }

    const cleaned = stripMarkupTags(trimmed).replace(/\s+/g, " ").trim();
    if (!cleaned || cleaned === prevCleaned) {
      continue;
    }

    prevCleaned = cleaned;
    outLines.push(cleaned);
  }

  return outLines.join(" ").replace(/\s+/g, " ").trim();
};
