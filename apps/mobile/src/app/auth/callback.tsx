import * as WebBrowser from 'expo-web-browser';
import { ActivityIndicator, View } from 'react-native';

import { Text } from '@/shared/ui/text';

WebBrowser.maybeCompleteAuthSession();

/**
 * Handles the `ortak://auth/callback` deep link route cleanly while
 * `signInWithGoogle` completes PKCE session exchange and root guards redirect.
 */
export default function AuthCallbackScreen() {
  return (
    <View className="flex-1 items-center justify-center bg-surface px-6">
      <ActivityIndicator size="large" color="#1D4ED8" />
      <Text variant="body" className="mt-4 text-center text-ink-muted">
        Google oturumu doğrulanıyor...
      </Text>
    </View>
  );
}
