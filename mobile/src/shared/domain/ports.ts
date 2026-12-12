/**
 * Shared kernel ports: the few abstractions every feature needs. Feature-specific
 * ports live in each feature's own `domain/ports.ts`.
 */
export type Unsubscribe = () => void;

export interface IdGenerator {
  next(prefix: string): string;
}

export interface Clock {
  now(): number;
}
