import { useLocalSearchParams } from 'expo-router';

import { ChatsScreen } from '@/features/chat';

export default function ChatsRoute() {
  const { characterId } = useLocalSearchParams<{ characterId?: string }>();
  return <ChatsScreen characterId={characterId} />;
}
