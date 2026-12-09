import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';

import { AppProviders } from '@/presentation/AppProviders';
import { useChatHydrated } from '@/presentation/hooks/chat';
import { useAppLifecycle } from '@/presentation/hooks/useAppLifecycle';
import { colors } from '@/presentation/theme/theme';

/** Routes are thin: they only compose presentation-layer screens. */
export default function RootLayout() {
  return (
    <AppProviders>
      <StatusBar style="light" />
      <RootNavigator />
    </AppProviders>
  );
}

function RootNavigator() {
  useAppLifecycle();
  const hydrated = useChatHydrated();

  if (!hydrated) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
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
  );
}
