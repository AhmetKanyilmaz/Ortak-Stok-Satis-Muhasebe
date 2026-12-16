import { formatMinorMoneyTr, type ProductRepository, PRODUCT_UNIT_SHORT_TR } from '@/features/catalog';
import { type CustomerRepository, type FinanceRepository } from '@/features/finance';
import { type InventoryRepository } from '@/features/inventory';
import {
  compareSupplierPricesForProduct,
  suggestReorderQuantities,
  type SupplierRepository,
} from '@/features/suppliers';
import { addMinor } from '@/shared/domain/money';
import { formatQuantity } from '@/shared/domain/quantity';

import { type AiAnalyticsToolName, type AiAssistantReply } from './entities';

export interface LocalAiFallbackDeps {
  readonly financeRepository: FinanceRepository;
  readonly customerRepository: CustomerRepository;
  readonly productRepository: ProductRepository;
  readonly inventoryRepository: InventoryRepository;
  readonly supplierRepository: SupplierRepository;
}

export function buildLocalDeterministicReply(
  organizationId: string,
  question: string,
  deps: LocalAiFallbackDeps,
): AiAssistantReply {
  const q = question.toLocaleLowerCase('tr-TR');
  const toolsUsed = new Set<AiAnalyticsToolName>();
  const dataSnapshot: Record<string, unknown> = {};
  const sections: string[] = [];

  const asksTopProducts =
    q.includes('en çok') ||
    q.includes('çok satılan') ||
    q.includes('daha çok sat') ||
    q.includes('popüler') ||
    q.includes('hangi ürünler');

  const asksReorderOrStock =
    q.includes('sipariş') ||
    q.includes('kritik') ||
    q.includes('biten') ||
    q.includes('azalan') ||
    q.includes('stok');

  const asksSupplierPrice =
    q.includes('tedarikçi') ||
    q.includes('uygun fiyat') ||
    q.includes('ucuz') ||
    q.includes('karşılaştır') ||
    q.includes('fiyat');

  const asksReceivablesOrCash =
    q.includes('veresiye') || q.includes('alacak') || q.includes('müşteri') || q.includes('kasa');

  const asksMonthly = q.includes('geçen ay') || q.includes('bu ay') || q.includes('aylık');
  const asksWeekly = q.includes('bu hafta') || q.includes('haftalık') || q.includes('hafta');

  if (asksTopProducts) {
    const period = asksMonthly ? 'monthly' : q.includes('bugün') ? 'daily' : 'weekly';
    const report = deps.financeRepository.getReportsSnapshot(organizationId, period);
    toolsUsed.add('ai_get_top_selling_products');
    dataSnapshot.topProducts = report.topProducts;

    if (report.topProducts.length === 0) {
      sections.push('Seçili dönemde henüz kaydedilmiş satış verisi bulunmuyor.');
    } else {
      const lines = report.topProducts
        .slice(0, 5)
        .map(
          (item, idx) =>
            `${idx + 1}. ${item.productName}: ${formatQuantity(item.netQuantityMilli)} adet/birim (${formatMinorMoneyTr(item.netRevenueMinor)})`,
        )
        .join('\n');
      sections.push(`En çok satan ürünler:\n${lines}`);
    }
  }

  if (asksReorderOrStock) {
    const products = deps.productRepository.list(organizationId, {
      includeArchived: false,
      limit: 500,
    });
    const balancesMap = deps.inventoryRepository.listBalancesForOrganization(organizationId);
    const links = deps.supplierRepository.listAllProductSupplierLinks(organizationId);
    const suppliers = deps.supplierRepository.listSuppliers(organizationId, false);
    const supplierNamesById: Record<string, string> = {};
    for (const sup of suppliers) {
      supplierNamesById[sup.id] = sup.name;
    }
    const suggestions = suggestReorderQuantities({
      products,
      balancesByProductId: balancesMap,
      productSupplierLinks: links,
      supplierNamesById,
    });

    const outOfStock = products.filter((p) => (balancesMap[p.id]?.currentStockMilli ?? 0) <= 0);
    toolsUsed.add('ai_get_critical_stock_and_reorders');
    dataSnapshot.criticalCount = suggestions.length;
    dataSnapshot.outOfStockCount = outOfStock.length;

    if (suggestions.length === 0 && outOfStock.length === 0) {
      sections.push('Tüm aktif ürünlerin stok seviyeleri yeterli görünüyor.');
    } else {
      const lines: string[] = [];
      for (const s of suggestions.slice(0, 5)) {
        const supText = s.suggestedSupplierName
          ? ` · Önerilen: ${s.suggestedSupplierName}`
          : '';
        lines.push(
          `- ${s.product.name}: Mevcut ${formatQuantity(s.currentStockMilli)}, Önerilen sipariş ${formatQuantity(s.suggestedQuantityMilli)}${supText}`,
        );
      }
      if (lines.length === 0) {
        for (const p of outOfStock.slice(0, 5)) {
          lines.push(`- ${p.name}: Tükendi (0 ${PRODUCT_UNIT_SHORT_TR[p.unit]})`);
        }
      }
      sections.push(`Kritik ve biten stok özeti:\n${lines.join('\n')}`);
    }
  }

  if (asksSupplierPrice) {
    const products = deps.productRepository.list(organizationId, {
      includeArchived: false,
      limit: 100,
    });
    const links = deps.supplierRepository.listAllProductSupplierLinks(organizationId);
    const suppliers = deps.supplierRepository.listSuppliers(organizationId, false);
    const supplierNamesById: Record<string, string> = {};
    for (const sup of suppliers) {
      supplierNamesById[sup.id] = sup.name;
    }

    toolsUsed.add('ai_get_supplier_price_comparison');
    const summaryLines: string[] = [];
    for (const p of products) {
      const productLinks = links.filter((l) => l.productId === p.id);
      const comparison = compareSupplierPricesForProduct(productLinks, supplierNamesById);
      const cheapest = comparison[0];
      if (cheapest) {
        summaryLines.push(
          `- ${p.name}: En uygun ${cheapest.supplierName} (${formatMinorMoneyTr(cheapest.lastPurchasePriceMinor)})`,
        );
      }
      if (summaryLines.length >= 5) {
        break;
      }
    }
    dataSnapshot.supplierPriceMatches = summaryLines.length;

    if (summaryLines.length === 0) {
      sections.push('Kayıtlı tedarikçi–ürün fiyat karşılaştırması henüz bulunmuyor.');
    } else {
      sections.push(`Tedarikçi fiyat özeti:\n${summaryLines.join('\n')}`);
    }
  }

  if (asksReceivablesOrCash) {
    const report = deps.financeRepository.getReportsSnapshot(organizationId, 'daily');
    const customers = deps.customerRepository.listCustomersWithBalances(organizationId);
    const openReceivables = customers
      .filter((c) => c.balanceMinor > 0)
      .sort((a, b) => b.balanceMinor - a.balanceMinor);
    const totalReceivables = openReceivables.reduce(
      (acc, c) => addMinor(acc, c.balanceMinor),
      0,
    );

    toolsUsed.add('ai_get_sales_and_profit_summary');
    dataSnapshot.cashBalanceMinor = report.cashRegister.netCashBalanceMinor;
    dataSnapshot.totalReceivablesMinor = totalReceivables;

    let text = `Net nakit kasa bakiyesi ${formatMinorMoneyTr(report.cashRegister.netCashBalanceMinor)}, toplam müşteri veresiye alacağı ${formatMinorMoneyTr(totalReceivables)}.`;
    if (openReceivables.length > 0) {
      const topDebtors = openReceivables
        .slice(0, 3)
        .map((c) => `${c.customer.name} (${formatMinorMoneyTr(c.balanceMinor)})`)
        .join(', ');
      text += ` Açık veresiye müşterileri: ${topDebtors}.`;
    }
    sections.push(text);
  }

  if (sections.length === 0 || (!asksTopProducts && !asksReorderOrStock && !asksSupplierPrice && !asksReceivablesOrCash)) {
    const period = asksMonthly ? 'monthly' : asksWeekly ? 'weekly' : 'daily';
    const report = deps.financeRepository.getReportsSnapshot(organizationId, period);
    const m = report.metrics;
    toolsUsed.add('ai_get_sales_and_profit_summary');
    dataSnapshot.metrics = m;

    const periodLabel = period === 'daily' ? 'Bugün' : period === 'weekly' ? 'Bu hafta' : 'Bu ay';
    sections.unshift(
      `${periodLabel} toplam ${m.saleCount} satış gerçekleşti. Net satış cirosu ${formatMinorMoneyTr(m.netRevenueMinor)}, brüt kâr ${formatMinorMoneyTr(m.grossProfitMinor)}, giderler sonrası net sonuç ${formatMinorMoneyTr(m.netOperatingResultMinor)}.`,
    );
  }

  return {
    answer: sections.join('\n\n'),
    toolsUsed: Array.from(toolsUsed),
    dataSnapshot,
    provider: 'mock',
    isMock: true,
    mode: 'local_fallback',
    isLocalFallback: true,
  };
}
