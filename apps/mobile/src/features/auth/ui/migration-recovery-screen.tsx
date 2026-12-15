import { View } from 'react-native';

import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

export interface MigrationRecoveryScreenProps {
  readonly diagnosticCode: string;
  readonly isRetrying: boolean;
  readonly onRetry: () => void;
}

/**
 * Safe recovery gate shown when local SQLite startup migration fails (ADR 0004).
 * Never exposes raw SQL internals and never wipes local ledger data.
 */
export function MigrationRecoveryScreen({
  diagnosticCode,
  isRetrying,
  onRetry,
}: MigrationRecoveryScreenProps) {
  return (
    <Screen
      title="Veritabanı doğrulaması gerekli"
      subtitle="Yerel verileriniz korunuyor">
      <View className="rounded-md border border-danger bg-surface-raised p-4">
        <Text variant="heading" className="mb-2 text-danger">
          Açılış kontrolü tamamlanamadı
        </Text>
        <Text variant="body" className="mb-3">
          Cihazdaki yerel veritabanı güncellenirken bir bütünlük uyarısı oluştu. Satış ve stok
          kayıtlarınızın zarar görmemesi için hiçbir veri silinmedi.
        </Text>
        <View className="mb-4 rounded-sm border border-border bg-surface p-3">
          <Text variant="caption" muted>
            Tanı kodu
          </Text>
          <Text variant="label" className="mt-1">
            {diagnosticCode}
          </Text>
        </View>
        <Button
          label="Tekrar Dene"
          onPress={onRetry}
          loading={isRetrying}
          variant="primary"
        />
      </View>
    </Screen>
  );
}
