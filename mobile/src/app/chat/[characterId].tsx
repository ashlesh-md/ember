import { useLocalSearchParams } from 'expo-router';

import { ChatScreen } from '@/presentation/screens/ChatScreen';

export default function ChatRoute() {
  const { characterId } = useLocalSearchParams<{ characterId: string }>();
  return <ChatScreen characterId={characterId} />;
}
