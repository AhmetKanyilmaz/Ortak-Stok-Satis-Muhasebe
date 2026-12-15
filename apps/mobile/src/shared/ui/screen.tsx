import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from './text';

interface ScreenProps {
  readonly title?: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
  /** Set to false for screens that manage their own scrolling (lists). */
  readonly scroll?: boolean;
}

/**
 * Standard screen shell: safe area, semantic background, optional header.
 * Every screen uses this so tokens and spacing stay consistent (docs/UI_UX.md §2).
 */
export function Screen({ title, subtitle, children, scroll = true }: ScreenProps) {
  const body = (
    <View className="flex-1 px-4">
      {title ? (
        <View className="pb-4 pt-2">
          <Text variant="display">{title}</Text>
          {subtitle ? (
            <Text variant="body" muted className="mt-1">
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-surface" edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </SafeAreaView>
  );
}
