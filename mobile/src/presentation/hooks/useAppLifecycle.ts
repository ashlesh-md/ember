import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { useContainer } from '@/di/ContainerContext';

import { bindQueryFocusToAppState } from '../state/queryClient';

/** Quick app switches (reply to a text, copy a link) shouldn't kill a streaming reply. */
const BACKGROUND_GRACE_MS = 30_000;

/**
 * Ties infrastructure to the app lifecycle:
 * - restore saved chats, then open the realtime connection
 * - background (native): flush writes now; close the socket after a grace period
 *   (battery, server connections)
 * - foreground: cancel the pending close / reconnect; TanStack Query refetches stale data
 *
 * On web, AppState follows tab visibility. Browsers keep WebSockets alive in
 * hidden tabs, so the socket is never closed there.
 */
export function useAppLifecycle(): void {
  const container = useContainer();

  useEffect(() => {
    const { restoreConversations, syncReplyStream } = container.useCases;
    let active = true;
    let closeTimer: ReturnType<typeof setTimeout> | null = null;
    const cancelClose = () => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
    };

    void restoreConversations.execute().then(() => {
      if (active) syncReplyStream.start();
    });

    const unbindFocus = bindQueryFocusToAppState();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        cancelClose();
        syncReplyStream.start();
      } else if (state === 'background') {
        void container.flushPersistence();
        if (Platform.OS === 'web' || closeTimer) return;
        closeTimer = setTimeout(() => {
          closeTimer = null;
          syncReplyStream.stop();
        }, BACKGROUND_GRACE_MS);
      }
    });

    return () => {
      active = false;
      cancelClose();
      sub.remove();
      unbindFocus();
      syncReplyStream.dispose();
    };
  }, [container]);
}
