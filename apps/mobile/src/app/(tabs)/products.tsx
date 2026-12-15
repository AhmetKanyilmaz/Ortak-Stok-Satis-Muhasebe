import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';

/** Product catalog + stock. CRUD lands in FT-03. */
export default function ProductsScreen() {
  return (
    <Screen title="Ürünler" subtitle="Katalog ve stok" scroll={false}>
      <EmptyState
        title="Henüz ürün yok"
        description="Ürün ekleme, barkod ve stok işlemleri FT-03 ve FT-04 checkpoint'lerinde geliyor."
      />
    </Screen>
  );
}
