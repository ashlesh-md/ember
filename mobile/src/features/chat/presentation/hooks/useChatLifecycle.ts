import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { useChatModule } from '../ChatModuleContext';

/** Quick app switches (reply to a text, copy a link) shouldn't kill a streaming reply. */
const BACKGROUND_GRACE_MS = 30_000;

/**
 * Ties infrastructure to the app lifecycle:
 * - restore saved chats, then open the realtime connection
 * - background (native): flush writes now; close the socket after a grace period
 *   (battery, server connections)
 * - foreground: cancel the pending close and reconnect
 *
 * On web, AppState follows tab visibility. Browsers keep WebSockets alive in
 * hidden tabs, so the socket is never closed there.
 */
export function useChatLifecycle(): void {
  const chat = useChatModule();

  useEffect(() => {
    const { restoreConversations, syncReplyStream } = chat.useCases;
    let active = true;
    let closeTimer: ReturnType<typeof setTimeout> | null = null;
    const cancelClose = () => {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
    };

    void restoreConversations.execute().then(() => {
      if (active) syncReplyStream.start();
    });

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        cancelClose();
        syncReplyStream.start();
      } else if (state === 'background') {
        void chat.flush();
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
      syncReplyStream.dispose();
    };
  }, [chat]);
}
