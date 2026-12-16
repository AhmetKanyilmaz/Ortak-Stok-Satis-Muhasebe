import { View } from 'react-native';

import { Text } from '@/shared/ui/text';

export interface StatTileProps {
  readonly label: string;
  readonly value: string;
  /** Optional hint shown under the value (e.g. the checkpoint that will fill it). */
  readonly hint?: string;
  readonly tone?: 'default' | 'danger' | 'success';
}

/** Compact KPI tile used by the dashboard and reports. */
export function StatTile({ label, value, hint, tone = 'default' }: StatTileProps) {
  return (
    <View className="flex-1 rounded-md border border-border bg-surface-raised p-4">
      <Text variant="caption" muted>
        {label}
      </Text>
      <Text variant="heading" mono tone={tone} className="mt-1">
        {value}
      </Text>
      {hint ? (
        <Text variant="caption" muted className="mt-1">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
