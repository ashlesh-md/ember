import { AppError } from '@/shared/domain/errors';

import { CharacterMemory, checkMemoryText, Memory } from '../domain/Memory';
import { MemoryGateway } from '../domain/ports';

const PROBLEM_MESSAGES = {
  empty: 'Write something to remember.',
  too_long: 'Keep it under 200 characters.',
} as const;

/** Use cases for the "What <Character> remembers" screen (FR-6.3). */
export class MemoryService {
  constructor(private readonly gateway: MemoryGateway) {}

  list(characterId: string): Promise<CharacterMemory> {
    return this.gateway.list(characterId);
  }

  async add(characterId: string, text: string): Promise<Memory> {
    return this.gateway.add(characterId, this.valid(text));
  }

  async edit(memoryId: string, text: string): Promise<Memory> {
    return this.gateway.edit(memoryId, this.valid(text));
  }

  remove(memoryId: string): Promise<void> {
    return this.gateway.remove(memoryId);
  }

  setEnabled(characterId: string, enabled: boolean): Promise<void> {
    return this.gateway.setEnabled(characterId, enabled);
  }

  forgetAll(characterId: string): Promise<void> {
    return this.gateway.forgetAll(characterId);
  }

  private valid(text: string): string {
    const problem = checkMemoryText(text);
    if (problem) throw new AppError('invalid', PROBLEM_MESSAGES[problem], false);
    return text.trim();
  }
}
