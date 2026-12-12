import { CharacterMemory, Memory } from './Memory';

/** The server's memory for this user, one character at a time. */
export interface MemoryGateway {
  list(characterId: string): Promise<CharacterMemory>;
  add(characterId: string, text: string): Promise<Memory>;
  edit(memoryId: string, text: string): Promise<Memory>;
  remove(memoryId: string): Promise<void>;
  setEnabled(characterId: string, enabled: boolean): Promise<void>;
  forgetAll(characterId: string): Promise<void>;
}
