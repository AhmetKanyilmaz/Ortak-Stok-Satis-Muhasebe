import { View } from 'react-native';

import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

const items = [
  { key: 'suppliers', label: 'Tedarikçiler', checkpoint: 'FT-05' },
  { key: 'customers', label: 'Müşteriler ve cariler', checkpoint: 'FT-07' },
  { key: 'finance', label: 'Finans ve kasa', checkpoint: 'FT-07' },
  { key: 'assistant', label: 'AI iş asistanı', checkpoint: 'FT-08' },
  { key: 'sync', label: 'Senkronizasyon', checkpoint: 'FT-06' },
  { key: 'settings', label: 'Ayarlar', checkpoint: 'FT-09' },
];

/** "More" hub: every module that does not deserve a primary tab. */
export default function MoreScreen() {
  return (
    <Screen title="Diğer" subtitle="Tüm modüller">
      <View className="rounded-md border border-border bg-surface-raised">
        {items.map((item, index) => (
          <View
            key={item.key}
            className={`flex-row items-center justify-between px-4 py-4 ${
              index > 0 ? 'border-t border-border' : ''
            }`}>
            <Text variant="body">{item.label}</Text>
            <Text variant="caption" muted>
              {item.checkpoint}
            </Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}
