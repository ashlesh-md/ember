import { act, renderHook } from '@testing-library/react-native';
import { Keyboard, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import { endOffset, isNearBottom, Scrollable, useStickToBottom } from '../presentation/hooks/useStickToBottom';

const metrics = (offset: number, content: number, viewport: number) => ({
  contentOffset: { x: 0, y: offset },
  contentSize: { width: 360, height: content },
  layoutMeasurement: { width: 360, height: viewport },
});
const scrollEvent = (offset: number, content: number, viewport: number) =>
  ({ nativeEvent: metrics(offset, content, viewport) }) as unknown as NativeSyntheticEvent<NativeScrollEvent>;
const layoutEvent = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } }) as LayoutChangeEvent;

describe('isNearBottom / endOffset', () => {
  it('counts the last fifth of a screen as "at the bottom"', () => {
    expect(isNearBottom(metrics(1400, 2000, 600))).toBe(true); // exactly at the end
    expect(isNearBottom(metrics(1300, 2000, 600))).toBe(true); // 100 hidden, under 120
    expect(isNearBottom(metrics(1200, 2000, 600))).toBe(false); // 200 hidden
    expect(isNearBottom(metrics(0, 300, 600))).toBe(true); // everything fits
  });

  it('never scrolls above the top', () => {
    expect(endOffset(2000, 600)).toBe(1400);
    expect(endOffset(300, 600)).toBe(0);
  });
});

describe('useStickToBottom', () => {
  let frames: FrameRequestCallback[] = [];
  const flushFrames = () => {
    const pending = frames;
    frames = [];
    pending.forEach((cb) => cb(0));
  };

  beforeEach(() => {
    frames = [];
    jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    jest.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  async function setup() {
    const list: Scrollable = { scrollToOffset: jest.fn() };
    const hook = await renderHook(() => useStickToBottom<Scrollable>());
    (hook.result.current.listRef as { current: Scrollable | null }).current = list;
    const props = () => hook.result.current.listProps;
    // Laid out: 600 tall viewport, 2000 tall conversation.
    await act(async () => {
      props().onLayout(layoutEvent(600));
      props().onContentSizeChange(360, 2000);
      flushFrames();
    });
    return { list, props, ...hook };
  }

  it('opens at the latest message', async () => {
    const { list } = await setup();
    expect(list.scrollToOffset).toHaveBeenCalledTimes(1); // both changes landed in one frame
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 1400, animated: false });
  });

  it('keeps the latest message above the keyboard when it opens', async () => {
    const { list, props } = await setup();
    await act(async () => {
      props().onLayout(layoutEvent(330)); // keyboard took 270
      flushFrames();
    });
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 1670, animated: false });
  });

  it('follows again once the keyboard has finished opening', async () => {
    const show = jest.spyOn(Keyboard, 'addListener');
    const { list } = await setup();
    const didShow = show.mock.calls.find(([event]) => event === 'keyboardDidShow')?.[1];
    expect(didShow).toBeDefined();
    (list.scrollToOffset as jest.Mock).mockClear();
    await act(async () => {
      didShow?.({} as never);
      flushFrames();
    });
    expect(list.scrollToOffset).toHaveBeenCalledWith({ offset: 1400, animated: false });
  });

  it('follows a reply as it streams in', async () => {
    const { list, props } = await setup();
    await act(async () => {
      props().onScroll(scrollEvent(1400, 2000, 600)); // our own scroll landing
      props().onContentSizeChange(360, 2080);
      flushFrames();
    });
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 1480, animated: false });
  });

  it('leaves the user alone while they read older messages', async () => {
    const { list, props } = await setup();
    (list.scrollToOffset as jest.Mock).mockClear();
    await act(async () => {
      props().onScrollBeginDrag();
      props().onScroll(scrollEvent(600, 2000, 600)); // dragged well up
      props().onContentSizeChange(360, 2100); // a reply arrives
      props().onLayout(layoutEvent(330)); // the keyboard opens
      flushFrames();
    });
    expect(list.scrollToOffset).not.toHaveBeenCalled();
  });

  it('follows again once the user scrolls back down', async () => {
    const { list, props } = await setup();
    await act(async () => {
      props().onScrollBeginDrag();
      props().onScroll(scrollEvent(600, 2000, 600));
      props().onScroll(scrollEvent(1350, 2000, 600)); // back near the end
      props().onContentSizeChange(360, 2100);
      flushFrames();
    });
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 1500, animated: false });
  });

  it('does not unpin when our own scroll passes through older messages', async () => {
    const { list, props } = await setup();
    await act(async () => {
      props().onScroll(scrollEvent(900, 2000, 600)); // mid-way, not a drag
      props().onContentSizeChange(360, 2100);
      flushFrames();
    });
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 1500, animated: false });
  });

  it('jumps to the latest when the user sends, even after reading older messages', async () => {
    const { list, props, result } = await setup();
    await act(async () => {
      props().onScrollBeginDrag();
      props().onScroll(scrollEvent(600, 2000, 600));
      result.current.scrollToLatest();
      flushFrames();
    });
    expect(list.scrollToOffset).toHaveBeenLastCalledWith({ offset: 1400, animated: false });
  });
});
