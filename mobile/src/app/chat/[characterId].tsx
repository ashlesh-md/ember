import { useLocalSearchParams } from 'expo-router';

import { ChatScreen } from '@/features/chat';

export default function ChatRoute() {
  const { characterId, conversationId } = useLocalSearchParams<{ characterId: string; conversationId?: string }>();
  return <ChatScreen characterId={characterId} conversationId={conversationId} />;
}
