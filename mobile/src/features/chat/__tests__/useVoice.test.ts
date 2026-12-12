import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as Speech from 'expo-speech';

import type { VoicePersona } from '@/features/characters';

import { ChatMessage } from '../domain/Conversation';
import { useVoice } from '../presentation/hooks/useVoice';

jest.mock('expo-speech', () => ({
  speak: jest.fn(),
  stop: jest.fn(() => Promise.resolve()),
  getAvailableVoicesAsync: jest.fn(() =>
    Promise.resolve([
      { identifier: 'basic-karen', name: 'Karen', language: 'en-AU', quality: 'Default' },
      { identifier: 'enh-karen', name: 'Karen (Enhanced)', language: 'en-AU', quality: 'Enhanced' },
      { identifier: 'fr', name: 'Amélie', language: 'fr-CA', quality: 'Enhanced' },
    ]),
  ),
  VoiceQuality: { Default: 'Default', Enhanced: 'Enhanced' },
}));

const speak = Speech.speak as jest.Mock;
const stop = Speech.stop as jest.Mock;
const spoken = () => speak.mock.calls.map((c) => c[0] as string);
/** Finish every queued utterance, as the engine would. */
const finishSpeaking = () => act(() => speak.mock.calls.forEach((c) => c[1]?.onDone?.()));

const persona: VoicePersona = { language: 'en', preferredVoices: ['Karen'], pitch: 1.1, rate: 0.85 };
const OPENED = 100;

const msg = (id: string, overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: 'assistant',
  text: '',
  createdAt: OPENED + 1,
  status: 'done',
  ...overrides,
});
const history: ChatMessage[] = [msg('greeting', { text: 'Hello there, traveller. Where to?', createdAt: 1 })];

async function setup(initial: ChatMessage[] = history) {
  return renderHook(({ messages }: { messages: ChatMessage[] }) => useVoice(messages, persona, OPENED), {
    initialProps: { messages: initial },
  });
}

beforeEach(() => jest.clearAllMocks());

describe('useVoice', () => {
  it('is off by default and never reads history', async () => {
    const { result } = await setup();
    await waitFor(() => expect(Speech.getAvailableVoicesAsync).toHaveBeenCalled());
    expect(result.current.voiceEnabled).toBe(false);
    expect(speak).not.toHaveBeenCalled();
  });

  it('narrates a streaming reply sentence by sentence, with the persona voice', async () => {
    const { result, rerender } = await setup();
    await act(() => result.current.toggleVoice());
    const user = msg('u1', { role: 'user', text: 'Tell me a story' });

    await rerender({ messages: [...history, user, msg('r1', { status: 'pending' })] });
    await rerender({ messages: [...history, user, msg('r1', { status: 'streaming', text: 'Once upon a time, a lighthouse. It' })] });
    // The first full sentence is spoken while the rest is still streaming in.
    expect(spoken()).toEqual(['Once upon a time, a lighthouse.']);

    await waitFor(() => expect(Speech.getAvailableVoicesAsync).toHaveBeenCalled());
    await rerender({
      messages: [...history, user, msg('r1', { status: 'streaming', text: 'Once upon a time, a lighthouse. It kept the ships safe all night. And' })],
    });
    await rerender({
      messages: [...history, user, msg('r1', { status: 'done', text: 'Once upon a time, a lighthouse. It kept the ships safe all night. And then?' })],
    });

    expect(spoken().join(' ')).toBe('Once upon a time, a lighthouse. It kept the ships safe all night. And then?');
    const options = speak.mock.calls[0]![1];
    expect(options).toMatchObject({ pitch: 1.1, rate: 0.85 });
    expect(result.current.speakingId).toBe('r1');
    await finishSpeaking();
    expect(result.current.speakingId).toBeUndefined();
  });

  it('picks the enhanced version of a preferred voice in the right language', async () => {
    const { result, rerender } = await setup();
    await waitFor(() => expect(Speech.getAvailableVoicesAsync).toHaveBeenCalled());
    await act(async () => undefined);
    await act(() => result.current.toggleVoice());
    await rerender({ messages: [...history, msg('r1', { text: 'A reply that is long enough to be spoken.' })] });
    expect(speak.mock.calls[0]![1].voice).toBe('enh-karen');
  });

  it('turning voice on does not read out the reply that is already on screen', async () => {
    const done = [...history, msg('r1', { text: 'You already read this one, right?' })];
    const { result, rerender } = await setup(done);
    await act(() => result.current.toggleVoice());
    await rerender({ messages: [...done] });
    expect(speak).not.toHaveBeenCalled();
  });

  it('stops talking when the user sends a new message (barge-in)', async () => {
    const reply = msg('r1', { text: 'A long reply that is being read aloud right now.' });
    const { result, rerender } = await setup([...history, reply]);
    await act(() => result.current.speakMessage(reply));
    expect(result.current.speakingId).toBe('r1');

    stop.mockClear();
    await rerender({
      messages: [...history, reply, msg('u2', { role: 'user', text: 'Wait' }), msg('r2', { status: 'pending' })],
    });
    expect(stop).toHaveBeenCalled();
    expect(result.current.speakingId).toBeUndefined();
  });

  it('stops narrating when the reply is cancelled', async () => {
    const { result, rerender } = await setup();
    await act(() => result.current.toggleVoice());
    const text = 'The first sentence is long enough to speak. The second';
    await rerender({ messages: [...history, msg('r1', { status: 'streaming', text })] });
    expect(spoken()).toHaveLength(1);
    stop.mockClear();
    await rerender({ messages: [...history, msg('r1', { status: 'cancelled', text })] });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(spoken()).toHaveLength(1); // the unfinished tail is not read
  });

  it('replay toggles: tapping Listen on the reply being read stops it', async () => {
    const reply = msg('r1', { text: 'Something worth hearing twice, surely.' });
    const { result } = await setup([...history, reply]);
    await act(() => result.current.speakMessage(reply));
    expect(spoken()).toEqual(['Something worth hearing twice, surely.']);
    await act(() => result.current.speakMessage(reply));
    expect(result.current.speakingId).toBeUndefined();
    expect(spoken()).toHaveLength(1);
  });

  it('ignores callbacks from speech that was already stopped', async () => {
    const a = msg('a', { text: 'First reply that will be interrupted.' });
    const b = msg('b', { text: 'Second reply that should keep playing.' });
    const { result } = await setup([...history, a, b]);
    await act(() => result.current.speakMessage(a));
    const staleDone = speak.mock.calls[0]![1].onDone;
    await act(() => result.current.speakMessage(b));
    await act(() => staleDone());
    expect(result.current.speakingId).toBe('b');
  });

  it('stops speech when the screen closes', async () => {
    const { unmount } = await setup();
    stop.mockClear();
    await unmount();
    expect(stop).toHaveBeenCalled();
  });
});
