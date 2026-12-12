import { useLocalSearchParams } from 'expo-router';

import { MemoryScreen } from '@/features/memory';

export default function MemoryRoute() {
  const { characterId } = useLocalSearchParams<{ characterId: string }>();
  return <MemoryScreen characterId={characterId} />;
}
