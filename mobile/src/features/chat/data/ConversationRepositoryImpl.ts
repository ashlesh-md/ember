import { Conversation, ConversationMap } from '../domain/Conversation';
import { ConversationRepository } from '../domain/ports';

import { KeyValueStorage, StorageKeys } from '@/shared/data/KeyValueStorage';

import { capForStorage, sanitiseStoredConversations } from './storedConversations';

const keyFor = (id: string) => `${StorageKeys.conversationPrefix}${id}`;

/**
 * Persists conversations, one storage value per chat plus an index of ids.
 *
 * One value per chat keeps every write small however many chats there are
 * (Android's AsyncStorage fails on very large values), and lets a save touch
 * only the chats that changed. Writes are debounced: a streaming reply changes
 * state ~25 times a second, so only the latest snapshot is written once things settle.
 */
export class ConversationRepositoryImpl implements ConversationRepository {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latest: ConversationMap | null = null;
  /** What is on disk, by reference: a chat is rewritten only when its object changed. */
  private written = new Map<string, Conversation>();

  constructor(
    private readonly storage: KeyValueStorage,
    private readonly debounceMs = 750,
  ) {}

  async loadAll(): Promise<ConversationMap> {
    const index = await this.storage.getJson<unknown>(StorageKeys.conversationIndex);
    if (index === null) return this.migrateLegacy();
    const ids = Array.isArray(index) ? index.filter((id): id is string => typeof id === 'string') : [];
    const raw: Record<string, unknown> = {};
    await Promise.all(
      ids.map(async (id) => {
        raw[id] = await this.storage.getJson<unknown>(keyFor(id));
      }),
    );
    const loaded = sanitiseStoredConversations(raw);
    this.written = new Map(Object.entries(loaded));
    return loaded;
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
    if (snapshot) await this.write(snapshot);
  }

  private async write(all: ConversationMap): Promise<void> {
    const capped = capForStorage(all);
    const changed = Object.keys(all).filter((id) => this.written.get(id) !== all[id]);
    const removed = [...this.written.keys()].filter((id) => !(id in all));
    const idsChanged = removed.length > 0 || changed.some((id) => !this.written.has(id));
    this.written = new Map(Object.entries(all));
    await Promise.all([
      ...changed.map((id) => this.storage.setJson(keyFor(id), capped[id])),
      ...removed.map((id) => this.storage.remove(keyFor(id))),
    ]);
    // The index goes last: until it lists a new chat, a crash only loses that chat, never others.
    if (idsChanged) await this.storage.setJson(StorageKeys.conversationIndex, Object.keys(all));
  }

  /** First launch after F7: move the single pre-F7 value (one chat per character) to per-chat values. */
  private async migrateLegacy(): Promise<ConversationMap> {
    const legacy = sanitiseStoredConversations(await this.storage.getJson<unknown>(StorageKeys.legacyConversations));
    if (Object.keys(legacy).length === 0) return legacy;
    await this.write(legacy);
    await this.storage.remove(StorageKeys.legacyConversations);
    return legacy;
  }
}
