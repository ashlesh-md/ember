/**
 * Composition root: the ONLY module that knows every concrete class.
 * Everything else depends on interfaces (ports) and receives its dependencies.
 * Tests build a container with fakes through `overrides`.
 */
import { QueryClient } from '@tanstack/react-query';

import { PendingReplies } from '@/application/PendingReplies';
import { CancelReply } from '@/application/usecases/CancelReply';
import { ClearConversation } from '@/application/usecases/ClearConversation';
import { GetCharacters } from '@/application/usecases/GetCharacters';
import { RestoreConversations } from '@/application/usecases/RestoreConversations';
import { RetryReply } from '@/application/usecases/RetryReply';
import { SendMessage } from '@/application/usecases/SendMessage';
import { StartConversation } from '@/application/usecases/StartConversation';
import { SyncReplyStream } from '@/application/usecases/SyncReplyStream';
import { API_URL, WS_URL } from '@/config/env';
import { AsyncKeyValueStorage } from '@/data/local/KeyValueStorage';
import { RealtimeClient } from '@/data/realtime/RealtimeClient';
import { WebSocketChatGateway } from '@/data/realtime/WebSocketChatGateway';
import { HttpClient } from '@/data/remote/HttpClient';
import { CharacterRepositoryImpl } from '@/data/repositories/CharacterRepositoryImpl';
import { ConversationRepositoryImpl } from '@/data/repositories/ConversationRepositoryImpl';
import { CharacterRepository, ChatGateway, Clock, ConversationRepository, IdGenerator } from '@/domain/ports';
import { ChatStore, createChatStore, ZustandChatStateStore } from '@/presentation/state/chatStore';
import { createQueryClient } from '@/presentation/state/queryClient';

export interface Container {
  chatStore: ChatStore;
  queryClient: QueryClient;
  /** Write pending chat history to disk immediately. */
  flushPersistence: () => Promise<void>;
  useCases: {
    getCharacters: GetCharacters;
    restoreConversations: RestoreConversations;
    startConversation: StartConversation;
    sendMessage: SendMessage;
    cancelReply: CancelReply;
    retryReply: RetryReply;
    clearConversation: ClearConversation;
    syncReplyStream: SyncReplyStream;
  };
}

export interface ContainerOverrides {
  characterRepository?: CharacterRepository;
  conversationRepository?: ConversationRepository;
  chatGateway?: ChatGateway;
  ids?: IdGenerator;
  clock?: Clock;
  queryClient?: QueryClient;
}

const randomIds: IdGenerator = {
  next: (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
};
const systemClock: Clock = { now: () => Date.now() };

export function createContainer(overrides: ContainerOverrides = {}): Container {
  // Data layer (adapters)
  const storage = new AsyncKeyValueStorage();
  const characterRepository =
    overrides.characterRepository ?? new CharacterRepositoryImpl(new HttpClient(API_URL), storage);
  const conversationRepository = overrides.conversationRepository ?? new ConversationRepositoryImpl(storage);
  const chatGateway = overrides.chatGateway ?? new WebSocketChatGateway(new RealtimeClient({ url: WS_URL }));
  const ids = overrides.ids ?? randomIds;
  const clock = overrides.clock ?? systemClock;

  // State
  const chatStore = createChatStore();
  const state = new ZustandChatStateStore(chatStore, conversationRepository);
  const pending = new PendingReplies();

  // Application layer (use cases)
  const startConversation = new StartConversation(state, ids, clock);
  const cancelReply = new CancelReply(state, chatGateway, pending);

  return {
    chatStore,
    queryClient: overrides.queryClient ?? createQueryClient(),
    flushPersistence: () => conversationRepository.flush(),
    useCases: {
      getCharacters: new GetCharacters(characterRepository),
      restoreConversations: new RestoreConversations(conversationRepository, state),
      startConversation,
      sendMessage: new SendMessage(state, chatGateway, pending, ids, clock),
      cancelReply,
      retryReply: new RetryReply(state, chatGateway, pending, ids),
      clearConversation: new ClearConversation(state, cancelReply, startConversation),
      syncReplyStream: new SyncReplyStream(state, chatGateway, pending),
    },
  };
}
