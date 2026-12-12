/** Something a character remembers about the user (PRD F6). */
export type MemoryCategory =
  | 'identity'
  | 'preference'
  | 'event'
  | 'relationship'
  | 'other'
  | 'health'
  | 'sexuality'
  | 'religion'
  | 'finances'
  | 'location';

export const MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  'identity', 'preference', 'event', 'relationship', 'other',
  'health', 'sexuality', 'religion', 'finances', 'location',
];

export interface Memory {
  readonly id: string;
  readonly characterId: string;
  readonly category: MemoryCategory;
  readonly text: string;
  /** "chat": the character picked it up; "user": typed or edited on the memory screen. */
  readonly source: 'chat' | 'user';
  readonly updatedAt: number;
}

export interface CharacterMemory {
  /** Off: the character neither learns nor uses memories (FR-6.3). */
  readonly enabled: boolean;
  readonly memories: readonly Memory[];
}

export const MAX_MEMORY_CHARS = 200;

export type MemoryTextProblem = 'empty' | 'too_long';

/** What the server would reject, checked before sending. */
export function checkMemoryText(text: string): MemoryTextProblem | null {
  const trimmed = text.trim();
  if (!trimmed) return 'empty';
  if (trimmed.length > MAX_MEMORY_CHARS) return 'too_long';
  return null;
}
