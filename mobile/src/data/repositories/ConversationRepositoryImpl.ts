import { ConversationMap } from '@/domain/entities/Conversation';
import { ConversationRepository } from '@/domain/ports';

import { KeyValueStorage, StorageKeys } from '../local/KeyValueStorage';

/**
 * Persists conversations with debounced writes. A streaming reply changes
 * state ~25 times a second; serialising all chats on every frame would waste
 * the JS thread, so only the latest snapshot is written once things settle.
 */
export class ConversationRepositoryImpl implements ConversationRepository {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latest: ConversationMap | null = null;

  constructor(
    private readonly storage: KeyValueStorage,
    private readonly debounceMs = 750,
  ) {}

  async loadAll(): Promise<ConversationMap> {
    return (await this.storage.getJson<ConversationMap>(StorageKeys.conversations)) ?? {};
  }

  saveAll(conversations: ConversationMap): void {
    this.latest = conversations;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.debounceMs);
  }

  /** Write the pending snapshot now (e.g. when the app goes to the background). */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const snapshot = this.latest;
    this.latest = null;
    if (snapshot) await this.storage.setJson(StorageKeys.conversations, snapshot);
  }
}
