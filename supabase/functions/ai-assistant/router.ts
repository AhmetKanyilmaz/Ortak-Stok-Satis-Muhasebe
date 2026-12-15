import { type AiAnalyticsToolName, type AiToolInvocation } from './types.ts';

function formatMinorTry(minor: unknown): string {
  const num = typeof minor === 'number' && Number.isFinite(minor) ? minor : 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(Math.round(num));
  const major = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, '0');
  const majorStr = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${majorStr},${cents} TL`;
}

function formatMilli(milli: unknown): string {
  const num = typeof milli === 'number' && Number.isFinite(milli) ? milli : 0;
  const whole = Math.floor(num / 1000);
  const frac = num % 1000;
  if (frac === 0) {
    return String(whole);
  }
  return `${whole},${String(frac).padStart(3, '0').replace(/0+$/, '')}`;
}

export function routeQuestionToTools(question: string): AiToolInvocation[] {
  const q = question.toLocaleLowerCase('tr-TR');
  const invocations: AiToolInvocation[] = [];

  const asksPreviousMonth =
    q.includes('geçen ay') || q.includes('önceki ay') || q.includes('kıyas') || q.includes('göre');
  const asksMonthly = q.includes('bu ay') || q.includes('aylık') || asksPreviousMonth;
  const asksWeekly = q.includes('bu hafta') || q.includes('haftalık') || q.includes('hafta');
  const asksDaily = q.includes('bugün') || q.includes('günlük') || q.includes('ne kadar kazandım');

  const asksTopProducts =
    q.includes('en çok') ||
    q.includes('çok satılan') ||
    q.includes('daha çok sat') ||
    q.includes('popüler') ||
    q.includes('hangi ürünler');

  const asksReorder =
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

  if (asksTopProducts) {
    const period = asksMonthly ? 'monthly' : asksDaily ? 'daily' : 'weekly';
    invocations.push({
      tool: 'ai_get_top_selling_products',
      params: { p_period: period, p_limit: 5 },
    });
  }

  if (asksReorder) {
    invocations.push({
      tool: 'ai_get_critical_stock_and_reorders',
      params: { p_limit: 10 },
    });
  }

  if (asksSupplierPrice) {
    invocations.push({
      tool: 'ai_get_supplier_price_comparison',
      params: { p_search: null, p_limit: 10 },
    });
  }

  if (asksPreviousMonth) {
    invocations.push({
      tool: 'ai_get_sales_and_profit_summary',
      params: { p_period: 'monthly' },
    });
    invocations.push({
      tool: 'ai_get_sales_and_profit_summary',
      params: { p_period: 'previous_month' },
    });
  } else if (asksMonthly) {
    invocations.push({
      tool: 'ai_get_sales_and_profit_summary',
      params: { p_period: 'monthly' },
    });
  } else if (asksWeekly && !asksTopProducts) {
    invocations.push({
      tool: 'ai_get_sales_and_profit_summary',
      params: { p_period: 'weekly' },
    });
  } else if (asksDaily || invocations.length === 0) {
    invocations.push({
      tool: 'ai_get_sales_and_profit_summary',
      params: { p_period: 'daily' },
    });
  }

  return invocations;
}

export function buildDeterministicMockAnswer(
  toolsUsed: readonly AiAnalyticsToolName[],
  dataSnapshot: Record<string, unknown>,
): string {
  const sections: string[] = [];

  const summary = dataSnapshot['ai_get_sales_and_profit_summary_daily'] ??
    dataSnapshot['ai_get_sales_and_profit_summary_weekly'] ??
    dataSnapshot['ai_get_sales_and_profit_summary_monthly'];

  if (summary && typeof summary === 'object') {
    const s = summary as Record<string, unknown>;
    const prev = dataSnapshot['ai_get_sales_and_profit_summary_previous_month'] as
      | Record<string, unknown>
      | undefined;

    const periodLabel =
      s.period === 'daily'
        ? 'Bugün'
        : s.period === 'weekly'
          ? 'Bu hafta'
          : 'Bu ay';

    let line = `${periodLabel} toplam ${String(s.sale_count ?? 0)} satış gerçekleşti. Net satış cirosu ${formatMinorTry(s.net_revenue_minor)}, brüt kâr ${formatMinorTry(s.gross_profit_minor)}, giderler sonrası net sonuç ${formatMinorTry(s.net_operating_result_minor)}.`;

    if (prev && typeof prev === 'object') {
      line += ` Geçen ay toplam ${String(prev.sale_count ?? 0)} satış ile ${formatMinorTry(prev.net_revenue_minor)} ciro ve ${formatMinorTry(prev.gross_profit_minor)} brüt kâr elde edilmişti.`;
    }
    sections.push(line);
  }

  const top = dataSnapshot['ai_get_top_selling_products'];
  if (top && typeof top === 'object') {
    const products = Array.isArray((top as Record<string, unknown>).products)
      ? ((top as Record<string, unknown>).products as Record<string, unknown>[])
      : [];
    if (products.length === 0) {
      sections.push('Seçili dönemde henüz en çok satan ürün verisi bulunmuyor.');
    } else {
      const list = products
        .slice(0, 5)
        .map(
          (p, i) =>
            `${i + 1}. ${String(p.product_name ?? 'Ürün')}: ${formatMilli(p.net_quantity_milli)} adet/birim (${formatMinorTry(p.net_revenue_minor)})`,
        )
        .join('\n');
      sections.push(`En çok satan ürünler:\n${list}`);
    }
  }

  const critical = dataSnapshot['ai_get_critical_stock_and_reorders'];
  if (critical && typeof critical === 'object') {
    const items = Array.isArray((critical as Record<string, unknown>).items)
      ? ((critical as Record<string, unknown>).items as Record<string, unknown>[])
      : [];
    if (items.length === 0) {
      sections.push('Kritik stok seviyesinin altında ürün bulunmuyor.');
    } else {
      const list = items
        .slice(0, 5)
        .map((it) => {
          const supText = it.recommended_supplier_name
            ? ` · Önerilen tedarikçi: ${String(it.recommended_supplier_name)}`
            : '';
          return `- ${String(it.product_name ?? 'Ürün')}: Mevcut ${formatMilli(it.current_stock_milli)}, Önerilen sipariş ${formatMilli(it.suggested_reorder_milli)}${supText}`;
        })
        .join('\n');
      sections.push(`Kritik stok ve sipariş önerileri:\n${list}`);
    }
  }

  const prices = dataSnapshot['ai_get_supplier_price_comparison'];
  if (prices && typeof prices === 'object') {
    const comparisons = Array.isArray((prices as Record<string, unknown>).comparisons)
      ? ((prices as Record<string, unknown>).comparisons as Record<string, unknown>[])
      : [];
    if (comparisons.length === 0) {
      sections.push('Kayıtlı ürün-tedarikçi fiyat karşılaştırma verisi bulunamadı.');
    } else {
      const list = comparisons
        .slice(0, 5)
        .map(
          (c) =>
            `- ${String(c.product_name ?? 'Ürün')} (${String(c.supplier_name ?? 'Tedarikçi')}): ${formatMinorTry(c.last_purchase_price_minor)}${c.is_lowest_price ? ' [En uygun]' : ''}`,
        )
        .join('\n');
      sections.push(`Tedarikçi fiyat özeti:\n${list}`);
    }
  }

  if (sections.length === 0) {
    return `Kullanılan araçlar (${toolsUsed.join(', ')}) üzerinden kayıtlı veri özeti oluşturulamadı.`;
  }

  return sections.join('\n\n');
}
