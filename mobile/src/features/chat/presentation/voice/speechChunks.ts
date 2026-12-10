/** Sentence end: punctuation (plus closing quotes or brackets) followed by whitespace, or a line break. */
const BOUNDARY = /[.!?…]+["')\]”’]*\s+|\n+/g;
/** Don't speak tiny fragments ("Hi.") on their own while more text is coming: they sound choppy. */
const MIN_CHUNK = 24;

export interface SpeechChunk {
  text: string;
  /** Offset in the full text where the next chunk starts. */
  end: number;
}

/**
 * The next piece of a (possibly still streaming) reply that is ready to be
 * spoken, starting at `from`. Only whole sentences are returned, so speech
 * never cuts a word in half; once `final`, the unfinished tail is too.
 * Returns null when nothing new is ready yet.
 */
export function nextSpeechChunk(text: string, from: number, final: boolean): SpeechChunk | null {
  if (from >= text.length) return null;

  // Whole sentences, at least MIN_CHUNK long. Final text is split the same way
  // (long utterances get cut off by some browsers), and its tail goes as is.
  let end = -1;
  BOUNDARY.lastIndex = from;
  for (let m = BOUNDARY.exec(text); m; m = BOUNDARY.exec(text)) {
    end = m.index + m[0].length;
    if (end - from >= MIN_CHUNK) break;
  }
  if (end === -1 || end - from < MIN_CHUNK) {
    if (!final) return null;
    end = text.length;
  }

  const chunk = text.slice(from, end).trim();
  if (!chunk) return final ? null : { text: '', end };
  return { text: chunk, end };
}
