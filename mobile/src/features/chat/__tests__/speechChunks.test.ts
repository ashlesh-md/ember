import { nextSpeechChunk } from '../presentation/voice/speechChunks';

/** Drain every chunk the way the voice engine does while a reply streams in. */
function speakAll(snapshots: string[]): string[] {
  const spoken: string[] = [];
  let offset = 0;
  snapshots.forEach((text, i) => {
    const final = i === snapshots.length - 1;
    for (let c = nextSpeechChunk(text, offset, final); c; c = nextSpeechChunk(text, offset, final)) {
      if (c.text) spoken.push(c.text);
      offset = c.end;
    }
  });
  return spoken;
}

describe('nextSpeechChunk', () => {
  it('waits for a whole sentence while streaming', () => {
    expect(nextSpeechChunk('Once upon a time there was a', 0, false)).toBeNull();
    expect(nextSpeechChunk('Once upon a time there was a fox. It', 0, false)).toEqual({
      text: 'Once upon a time there was a fox.',
      end: 34,
    });
  });

  it('joins short sentences instead of speaking fragments', () => {
    expect(nextSpeechChunk('Hi. Ok. Now a longer sentence follows here. And', 0, false)?.text).toBe(
      'Hi. Ok. Now a longer sentence follows here.',
    );
  });

  it('speaks the rest when the reply is final', () => {
    expect(nextSpeechChunk('Done. The end', 6, true)).toEqual({ text: 'The end', end: 13 });
    expect(nextSpeechChunk('Done.', 5, true)).toBeNull();
  });

  it('speaks a streamed reply exactly once, in order, with nothing cut mid-word', () => {
    const full = 'Okay okay okay. Give me your idea in one sentence! Then we iterate, fast.\nGo';
    const snapshots = [10, 20, 35, 52, 60, full.length].map((n) => full.slice(0, n));
    const spoken = speakAll(snapshots);
    expect(spoken.join(' ').replace(/\s+/g, ' ')).toBe(full.replace(/\s+/g, ' '));
    expect(spoken).toEqual(['Okay okay okay. Give me your idea in one sentence!', 'Then we iterate, fast.\nGo']);
  });

  it('splits a long finished reply into sentences for replay', () => {
    const text = 'The first sentence is long enough. The second one is long enough too. End';
    expect(speakAll([text])).toEqual([
      'The first sentence is long enough.',
      'The second one is long enough too.',
      'End',
    ]);
  });
});
