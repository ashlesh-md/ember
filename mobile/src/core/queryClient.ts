import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { AppError } from '@/shared/domain/errors';

/** Server state (TanStack Query): caching, dedupe, retries and background refetch. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60_000, // catalog changes rarely
        gcTime: 30 * 60_000,
        // Retry transient failures only; a 404 won't fix itself.
        retry: (failureCount, error) => failureCount < 2 && (!(error instanceof AppError) || error.retryable),
      },
    },
  });
}

/**
 * React Native has no window focus event: tell TanStack Query when the app
 * comes to the foreground, so stale queries refetch on resume.
 */
export function bindQueryFocusToAppState(): () => void {
  if (Platform.OS === 'web') return () => {};
  const sub = AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
  return () => sub.remove();
}

export const queryKeys = {
  characters: ['characters'] as const,
};
