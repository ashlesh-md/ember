import { act, renderHook } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';

import { useDictation } from '../presentation/hooks/useDictation';
import { FakeSpeechInput } from './support/fakes';

async function setup(speech = new FakeSpeechInput()) {
  const heard: string[] = [];
  const hook = await renderHook(() => useDictation(speech, 'en-US', (t) => heard.push(t)));
  return { speech, heard, ...hook };
}

let now = 0;
beforeEach(() => {
  now = 0;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('useDictation (hold to talk)', () => {
  it('listens while held and fills the field with what is said', async () => {
    const { speech, heard, result } = await setup();
    expect(result.current.available).toBe(true);
    await act(() => result.current.begin());
    expect(result.current.listening).toBe(true);
    expect(speech.current?.options).toEqual({ lang: 'en-US', continuous: false });
    await act(async () => speech.say('hello'));
    await act(async () => speech.say('hello there', true));
    now = 2000;
    await act(async () => result.current.end());
    expect(speech.sessions[0]?.stopped).toBe(true);
    await act(async () => speech.end());
    expect(result.current.listening).toBe(false);
    expect(heard).toEqual(['hello', 'hello there']);
  });

  it('treats a quick tap as a question and shows how to use it', async () => {
    jest.useFakeTimers();
    const { speech, result } = await setup();
    await act(() => result.current.begin());
    now = 100;
    await act(async () => result.current.end());
    expect(speech.sessions[0]?.aborted).toBe(true);
    expect(result.current).toMatchObject({ listening: false, hint: true });
    await act(async () => jest.advanceTimersByTime(2000));
    expect(result.current.hint).toBe(false);
    jest.useRealTimers();
  });

  it('asks for the microphone on first use; a press released during the prompt only shows the hint', async () => {
    const speech = new FakeSpeechInput();
    let grant!: (p: 'granted') => void;
    speech.requestPermission = () => new Promise((r) => (grant = r));
    const { result } = await setup(speech);
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.begin();
    });
    await act(async () => result.current.end()); // let go while the system prompt is up
    await act(async () => {
      grant('granted');
      await pending;
    });
    expect(speech.sessions).toHaveLength(0);
    expect(result.current.hint).toBe(true);
  });

  it('falls back to typing with a Settings link when the microphone is refused', async () => {
    const speech = new FakeSpeechInput();
    speech.permission = 'denied';
    const { result } = await setup(speech);
    await act(() => result.current.begin());
    expect(speech.sessions).toHaveLength(0);
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as { text: string; onPress?: () => void }[];
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    buttons.find((b) => b.text === 'Open Settings')?.onPress?.();
    expect(openSettings).toHaveBeenCalled();
  });

  it('explains when speech recognition is unavailable, and when permission is revoked mid-session', async () => {
    const speech = new FakeSpeechInput();
    speech.permission = 'unavailable';
    const { result } = await setup(speech);
    expect(result.current.available).toBe(false);
    await act(() => result.current.begin());
    expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Voice input unavailable');

    const other = await setup();
    await act(() => other.result.current.begin());
    await act(async () => other.speech.current?.listener.onError('not-allowed'));
    await act(async () => other.speech.current?.listener.onError('no-speech'));
    expect((Alert.alert as jest.Mock).mock.calls[1][0]).toBe('Microphone is off');
  });

  it('does nothing without a recogniser, and stops listening on unmount', async () => {
    const none = await renderHook(() => useDictation(undefined, 'en-US', jest.fn()));
    expect(none.result.current.available).toBe(false);
    await act(() => none.result.current.begin());
    await act(async () => none.result.current.end());

    const { speech, result, unmount } = await setup();
    await act(() => result.current.begin());
    await unmount();
    expect(speech.sessions[0]?.aborted).toBe(true);
  });
});
