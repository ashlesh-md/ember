import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { CharacterMemory } from '../domain/Memory';
import { useMemoryModule } from './MemoryModuleContext';

export const memoryQueryKeys = {
  character: (characterId: string) => ['memory', characterId] as const,
};

/** Server state: what one character remembers. */
export function useCharacterMemory(characterId: string) {
  const { service } = useMemoryModule();
  return useQuery({
    queryKey: memoryQueryKeys.character(characterId),
    queryFn: () => service.list(characterId),
    // Memories change in the background after chats: refetch when the screen opens.
    staleTime: 0,
  });
}

type Action =
  | { kind: 'add'; text: string }
  | { kind: 'edit'; id: string; text: string }
  | { kind: 'remove'; id: string }
  | { kind: 'enabled'; value: boolean }
  | { kind: 'forgetAll' };

/** Every change goes through one mutation that patches the cache optimistically. */
export function useMemoryAction(characterId: string) {
  const { service } = useMemoryModule();
  const client = useQueryClient();
  const key = memoryQueryKeys.character(characterId);

  return useMutation({
    mutationFn: async (action: Action): Promise<void> => {
      switch (action.kind) {
        case 'add':
          await service.add(characterId, action.text);
          return;
        case 'edit':
          await service.edit(action.id, action.text);
          return;
        case 'remove':
          return service.remove(action.id);
        case 'enabled':
          return service.setEnabled(characterId, action.value);
        case 'forgetAll':
          return service.forgetAll(characterId);
      }
    },
    onMutate: async (action) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<CharacterMemory>(key);
      if (previous) client.setQueryData<CharacterMemory>(key, optimistic(previous, action));
      return { previous };
    },
    onError: (_error, _action, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}

function optimistic(state: CharacterMemory, action: Action): CharacterMemory {
  switch (action.kind) {
    case 'edit':
      return { ...state, memories: state.memories.map((m) => (m.id === action.id ? { ...m, text: action.text.trim(), source: 'user' } : m)) };
    case 'remove':
      return { ...state, memories: state.memories.filter((m) => m.id !== action.id) };
    case 'enabled':
      return { ...state, enabled: action.value };
    case 'forgetAll':
      return { ...state, memories: [] };
    case 'add':
      return state; // the server assigns the id; the refetch shows it
  }
}
