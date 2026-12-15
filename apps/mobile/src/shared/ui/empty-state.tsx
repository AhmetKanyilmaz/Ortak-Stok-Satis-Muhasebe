import { View } from 'react-native';
import { Button } from './button';
import { Text } from './text';

export interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: React.ReactNode;
}

/** Empty state with a next action — mandatory state (docs/UI_UX.md §5). */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <View className="flex-1 items-center justify-center px-6 py-12">
      <Text variant="heading" className="text-center">
        {title}
      </Text>
      {description ? (
        <Text variant="body" muted className="mt-2 text-center">
          {description}
        </Text>
      ) : null}
      {action ? <View className="mt-6 w-full max-w-xs">{action}</View> : null}
    </View>
  );
}

export interface ErrorStateProps {
  readonly title?: string;
  readonly message: string;
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
}

/** Error state with cause and retry — mandatory state (docs/UI_UX.md §5). */
export function ErrorState({ title = 'Bir sorun oluştu', message, onRetry, retryLabel = 'Tekrar dene' }: ErrorStateProps) {
  return (
    <View className="flex-1 items-center justify-center px-6 py-12">
      <Text variant="heading" tone="danger" className="text-center">
        {title}
      </Text>
      <Text variant="body" muted className="mt-2 text-center">
        {message}
      </Text>
      {onRetry ? (
        <View className="mt-6 w-full max-w-xs">
          <Button label={retryLabel} onPress={onRetry} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}
