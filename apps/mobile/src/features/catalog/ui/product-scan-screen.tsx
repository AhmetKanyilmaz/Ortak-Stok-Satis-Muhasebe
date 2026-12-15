import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { resolveScannedBarcodeOutcome } from '@/features/catalog/domain/barcode';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

import { BarcodeScannerView } from './barcode-scanner-view';
import { useCatalogRepositories } from './catalog-provider';

export function ProductScanScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; productId?: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { productRepo } = useCatalogRepositories();
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);

  const isPickMode = params.mode === 'pick';

  const handleBarcodeAccepted = useCallback(
    (canonicalBarcode: string) => {
      if (isPickMode) {
        router.replace({
          pathname: '/products/form',
          params: {
            ...(params.productId ? { productId: params.productId } : {}),
            barcode: canonicalBarcode,
          },
        });
        return;
      }

      if (!activeOrganizationId) {
        return;
      }

      const found = productRepo.findByBarcode(activeOrganizationId, canonicalBarcode);
      const outcome = resolveScannedBarcodeOutcome(found, canonicalBarcode);

      if (outcome.kind === 'found') {
        setUnknownBarcode(null);
        router.replace({
          pathname: '/products/form',
          params: { productId: outcome.product.id },
        });
        return;
      }

      setUnknownBarcode(outcome.barcode);
    },
    [activeOrganizationId, isPickMode, params.productId, productRepo, router],
  );

  return (
    <Screen
      title={isPickMode ? 'Barkod Seç' : 'Barkod Tara'}
      subtitle={
        isPickMode
          ? 'Ürün formuna aktarılacak barkodu okutun'
          : 'Kayıtlı ürünü açın veya yeni ürün oluşturun'
      }>
      {unknownBarcode ? (
        <View className="mb-4 rounded-md border border-warning bg-surface-raised p-4">
          <Text variant="heading" className="mb-1">
            Barkod bulunamadı
          </Text>
          <Text variant="body" muted className="mb-4">
            {`${unknownBarcode} barkoduyla kayıtlı aktif bir ürün yok. Bu barkodla hemen yeni ürün oluşturabilirsiniz.`}
          </Text>
          <View className="gap-3">
            <Button
              label="Bu Barkodla Yeni Ürün Ekle"
              variant="primary"
              onPress={() => {
                const code = unknownBarcode;
                setUnknownBarcode(null);
                router.replace({
                  pathname: '/products/form',
                  params: { barcode: code },
                });
              }}
            />
            <Button
              label="Tekrar Tara"
              variant="secondary"
              onPress={() => {
                setUnknownBarcode(null);
              }}
            />
          </View>
        </View>
      ) : null}

      <BarcodeScannerView
        isPaused={Boolean(unknownBarcode)}
        onBarcodeAccepted={handleBarcodeAccepted}
      />

      <View className="mt-6">
        <Button
          label="Vazgeç"
          variant="ghost"
          onPress={() => {
            router.back();
          }}
        />
      </View>
    </Screen>
  );
}
