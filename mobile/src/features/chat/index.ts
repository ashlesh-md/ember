/**
 * Public API of the chat feature (real-time conversations).
 * Other modules import only from here (UI, hooks, types) or from `./module`
 * (dependency wiring). Everything else is internal.
 */
export type { ChatMessage, ChatPartner, Conversation } from './domain/Conversation';
export { ChatScreen } from './presentation/ChatScreen';
export { ChatsScreen } from './presentation/ChatsScreen';
export { ChatModuleProvider } from './presentation/ChatModuleContext';
export { ConnectionBanner } from './presentation/components/ConnectionBanner';
export { LiveIndicator } from './presentation/components/LiveIndicator';
export { useChatHydrated, useLastMessagePreview, useRecentChats } from './presentation/hooks/chat';
export { useChatLifecycle } from './presentation/hooks/useChatLifecycle';
