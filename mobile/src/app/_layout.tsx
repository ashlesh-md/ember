import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { hydrateChatStore } from '@/features/chat/chatStore';
import { chatService } from '@/features/chat/ChatService';
import { colors } from '@/ui/theme';

/**
 * App shell: restore persisted state before first paint, and tie the realtime
 * connection to the app lifecycle (no open socket while backgrounded: saves
 * battery and server connections).
 */
export default function RootLayout() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    void hydrateChatStore().then(() => {
      if (!mounted) return;
      setReady(true);
      chatService.start();
    });

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') chatService.start();
      else if (state === 'background') chatService.stop();
    });

    return () => {
      mounted = false;
      sub.remove();
      chatService.stop();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {ready ? (
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="chat/[characterId]" options={{ title: '' }} />
        </Stack>
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}
    </SafeAreaProvider>
  );
}
