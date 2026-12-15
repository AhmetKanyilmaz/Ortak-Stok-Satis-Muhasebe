import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';

/** Quick sale entry point. Scanner + cart + checkout land in FT-03/FT-04. */
export default function SaleScreen() {
  return (
    <Screen title="Hızlı satış" subtitle="Barkod okut veya ürün ara" scroll={false}>
      <EmptyState
        title="Kasa hazır"
        description="Barkod tarayıcı FT-03, sepet ve ödeme FT-04 checkpoint'inde bağlanacak."
      />
    </Screen>
  );
}
