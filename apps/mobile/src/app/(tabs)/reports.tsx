import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';

/** Reports and analytics. Real aggregates land in FT-07. */
export default function ReportsScreen() {
  return (
    <Screen title="Raporlar" subtitle="Satış, kâr ve stok" scroll={false}>
      <EmptyState
        title="Rapor verisi yok"
        description="Günlük/haftalık/aylık satış ve kâr raporları FT-07 checkpoint'inde gelecek."
      />
    </Screen>
  );
}
