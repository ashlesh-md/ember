import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';

import { AppProviders } from '@/core/AppProviders';
import { useChatHydrated, useChatLifecycle } from '@/features/chat';
import { MinorScreen, OnboardingScreen, useEntryGate } from '@/features/preferences';
import { useT } from '@/shared/i18n';
import { colors } from '@/shared/ui/theme';

/** Routes are thin: they only compose feature screens. */
export default function RootLayout() {
  return (
    <AppProviders>
      <StatusBar style="light" />
      <RootNavigator />
    </AppProviders>
  );
}

function RootNavigator() {
  useChatLifecycle();
  const hydrated = useChatHydrated();
  const gate = useEntryGate();
  const t = useT();

  if (!hydrated || gate === 'loading') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  // Age check and onboarding come before any chat (PRD FR-1.1, FR-1.10).
  if (gate === 'onboarding') return <OnboardingScreen />;
  if (gate === 'minor') return <MinorScreen />;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        // Just the chevron: otherwise iOS labels it with the previous route's name ("index").
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="chat/[characterId]" options={{ title: '' }} />
      <Stack.Screen name="chats" options={{ title: t('chats.title') }} />
      <Stack.Screen name="settings" options={{ title: t('nav.settings') }} />
      <Stack.Screen name="memory/[characterId]" options={{ title: t('nav.memory') }} />
    </Stack>
  );
}
