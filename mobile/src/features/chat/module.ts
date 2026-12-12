/**
 * The chat feature's composition root: the only file in the feature that knows
 * every concrete class. Use cases receive ports; tests pass fakes for them.
 */
import { KeyValueStorage } from '@/shared/data/KeyValueStorage';
import { Clock, IdGenerator } from '@/shared/domain/ports';

import { CancelReply } from './application/CancelReply';
import { ClearConversation } from './application/ClearConversation';
import { PendingReplies } from './application/PendingReplies';
import { RestoreConversations } from './application/RestoreConversations';
import { RetryReply } from './application/RetryReply';
import { SendMessage } from './application/SendMessage';
import { StartConversation } from './application/StartConversation';
import { SyncReplyStream } from './application/SyncReplyStream';
import { ConversationRepositoryImpl } from './data/ConversationRepositoryImpl';
import { RealtimeClient } from './data/realtime/RealtimeClient';
import { WebSocketChatGateway } from './data/realtime/WebSocketChatGateway';
import { ChatGateway, ConversationRepository } from './domain/ports';
import { ChatStore, createChatStore, ZustandChatStateStore } from './presentation/state/chatStore';

export interface ChatModule {
  store: ChatStore;
  /** Write pending chat history to disk immediately. */
  flush: () => Promise<void>;
  useCases: {
    restoreConversations: RestoreConversations;
    startConversation: StartConversation;
    sendMessage: SendMessage;
    cancelReply: CancelReply;
    retryReply: RetryReply;
    clearConversation: ClearConversation;
    syncReplyStream: SyncReplyStream;
  };
}

export interface ChatModuleDeps {
  gateway: ChatGateway;
  conversations: ConversationRepository;
  ids: IdGenerator;
  clock: Clock;
}

export function createChatModule({ gateway, conversations, ids, clock }: ChatModuleDeps): ChatModule {
  const store = createChatStore();
  const state = new ZustandChatStateStore(store, conversations);
  const pending = new PendingReplies();

  const startConversation = new StartConversation(state, ids, clock);
  const cancelReply = new CancelReply(state, gateway, pending);

  return {
    store,
    flush: () => conversations.flush(),
    useCases: {
      restoreConversations: new RestoreConversations(conversations, state),
      startConversation,
      sendMessage: new SendMessage(state, gateway, pending, ids, clock),
      cancelReply,
      retryReply: new RetryReply(state, gateway, pending, ids),
      clearConversation: new ClearConversation(state, cancelReply, startConversation),
      syncReplyStream: new SyncReplyStream(state, gateway, pending),
    },
  };
}

/** Production adapters for this feature's ports. */
export function createChatAdapters(infra: {
  storage: KeyValueStorage;
  wsUrl: string;
}): Pick<ChatModuleDeps, 'gateway' | 'conversations'> {
  return {
    gateway: new WebSocketChatGateway(new RealtimeClient({ url: infra.wsUrl })),
    conversations: new ConversationRepositoryImpl(infra.storage),
  };
}
