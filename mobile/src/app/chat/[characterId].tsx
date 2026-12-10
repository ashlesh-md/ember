import { useLocalSearchParams } from 'expo-router';

import { ChatScreen } from '@/features/chat';

export default function ChatRoute() {
  const { characterId } = useLocalSearchParams<{ characterId: string }>();
  return <ChatScreen characterId={characterId} />;
}
