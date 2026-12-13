/**
 * Tracks which conversation each in-flight request belongs to, so incoming
 * stream events (which only carry a request id) find their conversation.
 * Shared by the use cases that start, cancel and receive replies.
 */
export class PendingReplies {
  private readonly byRequest = new Map<string, string>();

  add(requestId: string, conversationId: string): void {
    this.byRequest.set(requestId, conversationId);
  }

  conversationFor(requestId: string): string | undefined {
    return this.byRequest.get(requestId);
  }

  remove(requestId: string): void {
    this.byRequest.delete(requestId);
  }

  /** Remove everything and return the affected conversations. */
  drain(): Set<string> {
    const affected = new Set(this.byRequest.values());
    this.byRequest.clear();
    return affected;
  }

  get size(): number {
    return this.byRequest.size;
  }
}
