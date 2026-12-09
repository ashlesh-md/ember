import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Resolve the backend host for local development:
 * - EXPO_PUBLIC_API_URL wins (staging / production builds set this)
 * - on a physical device, reuse the LAN IP of the Expo dev server
 * - Android emulator reaches the host machine via 10.0.2.2
 */
function devHost(): string {
  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.20:8081"
  if (hostUri) return hostUri.split(':')[0] ?? 'localhost';
  return Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost()}:8000`).replace(/\/$/, '');
export const WS_URL = `${API_URL.replace(/^http/, 'ws')}/v1/chat`;

/** How many recent messages are sent as context with each request. Server caps this too. */
export const HISTORY_WINDOW = 30;
