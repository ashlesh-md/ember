import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Keyboard, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** How close to the end (as a share of the visible height) still counts as "reading the latest". */
export const NEAR_BOTTOM_SHARE = 0.2;

type Metrics = Pick<NativeScrollEvent, 'contentOffset' | 'contentSize' | 'layoutMeasurement'>;

/** True when the end of the content is on screen, or close enough that the user is following along. */
export function isNearBottom({ contentOffset, contentSize, layoutMeasurement }: Metrics, share = NEAR_BOTTOM_SHARE): boolean {
  const hidden = contentSize.height - layoutMeasurement.height - contentOffset.y;
  return hidden <= layoutMeasurement.height * share;
}

/** The scroll offset that puts the end of the content at the bottom of the viewport. */
export function endOffset(contentHeight: number, viewportHeight: number): number {
  return Math.max(0, contentHeight - viewportHeight);
}

export interface Scrollable {
  scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
}

/**
 * Keeps a chat list pinned to its newest message while the user is at (or near) the bottom:
 * when the chat opens, when the keyboard shrinks the list, and while a reply streams in or
 * grows. Once the user drags up to read older messages it leaves them alone until they come
 * back down (or send something).
 *
 * FlashList's own `autoscrollToBottomThreshold` only arms on a scroll event and disarms after
 * one use, so a resize or a reply growing in place never triggers it; this replaces it.
 *
 * It scrolls to an offset worked out from the measured sizes rather than calling `scrollToEnd`,
 * and follows again once the keyboard has finished moving: on iOS the keyboard view animates
 * the list's frame, and a scroll made mid-animation is clamped to the frame's height at that
 * moment, so it would stop short of the end.
 */
export function useStickToBottom<T extends Scrollable>() {
  const listRef = useRef<T>(null);
  // Start pinned: a conversation opens at its latest message.
  const pinned = useRef(true);
  // Only the user's own drags may unpin; our own scrolls pass through "not near" offsets too.
  const userDragging = useRef(false);
  const size = useRef({ content: 0, viewport: 0 });
  const frame = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const toEnd = useCallback(() => {
    if (frame.current !== null) return; // one scroll per frame, however many changes landed
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const { content, viewport } = size.current;
      if (!viewport) return; // not laid out yet: onLayout will follow
      userDragging.current = false;
      listRef.current?.scrollToOffset({ offset: endOffset(content, viewport), animated: false });
    });
  }, []);

  const follow = useCallback(() => {
    if (pinned.current) toEnd();
  }, [toEnd]);

  useEffect(() => {
    const subs = [Keyboard.addListener('keyboardDidShow', follow), Keyboard.addListener('keyboardDidHide', follow)];
    return () => subs.forEach((s) => s.remove());
  }, [follow]);

  /** Jump to the newest message and stay there, e.g. after the user sends one. */
  const scrollToLatest = useCallback(() => {
    pinned.current = true;
    toEnd();
  }, [toEnd]);

  const listProps = useMemo(
    () => ({
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (isNearBottom(e.nativeEvent)) pinned.current = true;
        else if (userDragging.current) pinned.current = false;
      },
      onScrollBeginDrag: () => {
        userDragging.current = true;
      },
      // The list got shorter or taller: the keyboard opened or closed, or a banner came and went.
      onLayout: (e: LayoutChangeEvent) => {
        size.current.viewport = e.nativeEvent.layout.height;
        follow();
      },
      // A message arrived, a reply streamed more text, or feedback/actions appeared under it.
      onContentSizeChange: (_: number, height: number) => {
        size.current.content = height;
        follow();
      },
    }),
    [follow],
  );

  return { listRef, listProps, scrollToLatest };
}
