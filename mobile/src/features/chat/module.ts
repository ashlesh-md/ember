/**
 * The chat feature's composition root: the only file in the feature that knows
 * every concrete class. Use cases receive ports; tests pass fakes for them.
 */
import { HttpClient } from '@/shared/data/HttpClient';
import { KeyValueStorage } from '@/shared/data/KeyValueStorage';
import { Analytics } from '@/shared/domain/analytics';
import { Clock, IdGenerator } from '@/shared/domain/ports';

import { CancelReply } from './application/CancelReply';
import { DeleteConversation, NewConversation, OpenConversation, PinConversation } from './application/Conversations';
import { AcknowledgeSafety, EditLastMessage, RateReply, RegenerateReply, ReportMessage } from './application/MessageActions';
import { PendingReplies } from './application/PendingReplies';
import { RestoreConversations } from './application/RestoreConversations';
import { RetryReply } from './application/RetryReply';
import { SendMessage } from './application/SendMessage';
import { SyncReplyStream } from './application/SyncReplyStream';
import { ConversationRepositoryImpl } from './data/ConversationRepositoryImpl';
import { ExpoSpeechInput } from './data/ExpoSpeechInput';
import { FeedbackGatewayImpl } from './data/FeedbackGatewayImpl';
import { RealtimeClient } from './data/realtime/RealtimeClient';
import { WebSocketChatGateway } from './data/realtime/WebSocketChatGateway';
import { ChatGateway, ConversationRepository, FeedbackGateway, ReplyOptionsProvider } from './domain/ports';
import { SpeechInput } from './domain/speech';
import { ChatStore, createChatStore, ZustandChatStateStore } from './presentation/state/chatStore';

export interface ChatModule {
  store: ChatStore;
  /** The device speech recogniser, for dictation and conversation mode (PRD F5). */
  speech: SpeechInput;
  /** Write pending chat history to disk immediately. */
  flush: () => Promise<void>;
  useCases: {
    restoreConversations: RestoreConversations;
    openConversation: OpenConversation;
    newConversation: NewConversation;
    deleteConversation: DeleteConversation;
    pinConversation: PinConversation;
    sendMessage: SendMessage;
    cancelReply: CancelReply;
    retryReply: RetryReply;
    syncReplyStream: SyncReplyStream;
    regenerateReply: RegenerateReply;
    editLastMessage: EditLastMessage;
    rateReply: RateReply;
    reportMessage: ReportMessage;
    acknowledgeSafety: AcknowledgeSafety;
  };
}

export interface ChatModuleDeps {
  gateway: ChatGateway;
  conversations: ConversationRepository;
  feedback: FeedbackGateway;
  speech: SpeechInput;
  /** The user's romance setting, country and device id, read on every request. */
  options: ReplyOptionsProvider;
  analytics: Analytics;
  ids: IdGenerator;
  clock: Clock;
}

export function createChatModule(deps: ChatModuleDeps): ChatModule {
  const { gateway, conversations, feedback, speech, options, analytics, ids, clock } = deps;
  const store = createChatStore();
  const state = new ZustandChatStateStore(store, conversations);
  const pending = new PendingReplies();
  const reply = { state, gateway, pending, options };

  const cancelReply = new CancelReply(state, gateway, pending);

  return {
    store,
    speech,
    flush: () => conversations.flush(),
    useCases: {
      restoreConversations: new RestoreConversations(conversations, state),
      openConversation: new OpenConversation(state, ids, clock),
      newConversation: new NewConversation(state, ids, clock, analytics),
      deleteConversation: new DeleteConversation(state, cancelReply, analytics),
      pinConversation: new PinConversation(state, analytics),
      sendMessage: new SendMessage(reply, ids, clock, analytics),
      cancelReply,
      retryReply: new RetryReply(reply, ids),
      syncReplyStream: new SyncReplyStream(state, gateway, pending, analytics),
      regenerateReply: new RegenerateReply(reply, ids, analytics),
      editLastMessage: new EditLastMessage(reply, ids, clock, analytics),
      rateReply: new RateReply(state, feedback, analytics),
      reportMessage: new ReportMessage(state, feedback, analytics),
      acknowledgeSafety: new AcknowledgeSafety(state),
    },
  };
}

/** Production adapters for this feature's ports. */
export function createChatAdapters(infra: {
  storage: KeyValueStorage;
  http: HttpClient;
  wsUrl: string;
}): Pick<ChatModuleDeps, 'gateway' | 'conversations' | 'feedback' | 'speech'> {
  return {
    gateway: new WebSocketChatGateway(new RealtimeClient({ url: infra.wsUrl })),
    conversations: new ConversationRepositoryImpl(infra.storage),
    feedback: new FeedbackGatewayImpl(infra.http),
    speech: new ExpoSpeechInput(),
  };
}
