import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { SupabaseAuthGateway } from '@/features/auth/infrastructure/supabase-auth-gateway';
import { createUuidV7 } from '@/shared/domain/ids';

const nodeHttpFetch: typeof fetch = async (input, init) => {
  const targetUrl =
    typeof input === 'string'
      ? new URL(input)
      : input instanceof URL
        ? input
        : new URL(input.url);

  const headersRecord: Record<string, string> = {};
  if (init?.headers) {
    const h = new Headers(init.headers);
    h.forEach((value, key) => {
      headersRecord[key] = value;
    });
  }

  const bodyText =
    typeof init?.body === 'string'
      ? init.body
      : init?.body instanceof Uint8Array
        ? Buffer.from(init.body).toString('utf8')
        : undefined;

  if (bodyText !== undefined && !headersRecord['content-length']) {
    headersRecord['content-length'] = String(Buffer.byteLength(bodyText, 'utf8'));
  }

  return new Promise<Response>((resolve, reject) => {
    const req = http.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: init?.method ?? 'GET',
        headers: headersRecord,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const rawBody = Buffer.concat(chunks).toString('utf8');
          const responseHeaders = new Headers();
          for (const [key, val] of Object.entries(res.headers)) {
            if (Array.isArray(val)) {
              responseHeaders.set(key, val.join(', '));
            } else if (typeof val === 'string') {
              responseHeaders.set(key, val);
            }
          }
          const status = res.statusCode ?? 200;
          const body = status === 204 || status === 205 || status === 304 ? null : rawBody;
          resolve(
            new Response(body, {
              status,
              statusText: res.statusMessage ?? '',
              headers: responseHeaders,
            }),
          );
        });
      },
    );

    req.on('error', reject);
    if (bodyText !== undefined) {
      req.write(bodyText);
    }
    req.end();
  });
};

function readLocalSupabaseEnv(): { url: string; anonKey: string } {
  const envPath = path.resolve(__dirname, '../../../../.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  const entries = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      entries.set(trimmed.slice(0, eqIndex).trim(), trimmed.slice(eqIndex + 1).trim());
    }
  }
  const url = entries.get('EXPO_PUBLIC_SUPABASE_URL') ?? 'http://127.0.0.1:56321';
  const anonKey = entries.get('EXPO_PUBLIC_SUPABASE_ANON_KEY') ?? '';
  if (!anonKey) {
    throw new Error('EXPO_PUBLIC_SUPABASE_ANON_KEY is missing in apps/mobile/.env.local');
  }
  return { url, anonKey };
}

function createTestClient(url: string, anonKey: string): SupabaseClient {
  const memoryStore = new Map<string, string>();
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem: async (k) => memoryStore.get(k) ?? null,
        setItem: async (k, v) => {
          memoryStore.set(k, v);
        },
        removeItem: async (k) => {
          memoryStore.delete(k);
        },
      },
    },
    global: {
      fetch: nodeHttpFetch,
    },
  });
}

describe('FT-08 AI Analytics RPCs & Tenant Isolation', () => {
  const { url, anonKey } = readLocalSupabaseEnv();

  it('returns deterministic metrics for Tenant A and rejects Tenant B with FORBIDDEN', async () => {
    const nonce = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const clientA = createTestClient(url, anonKey);
    const clientB = createTestClient(url, anonKey);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const signUpA = await gatewayA.signUp({
      email: `ft08-a-${nonce}@example.com`,
      password: 'TestPassword123!',
      fullName: 'AI Tenant A',
    });
    if (signUpA.kind !== 'authenticated') {
      throw new Error('Expected Tenant A signUp to authenticate.');
    }
    const orgA = await gatewayA.createOrganizationWithOwner({
      name: `AI İşletme A ${nonce}`,
      taxOffice: null,
      taxNumber: null,
    });

    const signUpB = await gatewayB.signUp({
      email: `ft08-b-${nonce}@example.com`,
      password: 'TestPassword123!',
      fullName: 'AI Tenant B',
    });
    if (signUpB.kind !== 'authenticated') {
      throw new Error('Expected Tenant B signUp to authenticate.');
    }
    await gatewayB.createOrganizationWithOwner({
      name: `AI İşletme B ${nonce}`,
      taxOffice: null,
      taxNumber: null,
    });

    const nowMs = Date.now();
    const productId = createUuidV7();
    const supplierCheapId = createUuidV7();
    const supplierExpensiveId = createUuidV7();
    const saleId = createUuidV7();
    const saleItemId = createUuidV7();
    const movementId = createUuidV7();
    const expenseId = createUuidV7();

    // 1. Seed Product (minStock = 5 units -> 5000 milli)
    const { error: prodErr } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'product.upsert',
      p_payload: {
        id: productId,
        name: 'Türk Kahvesi 100g',
        barcode: null,
        sku: 'KAHVE-100',
        purchasePriceMinor: 3000,
        salePriceMinor: 5000,
        vatRatePercent: 1,
        unit: 'piece',
        minStockMilli: 5000,
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    });
    expect(prodErr).toBeNull();

    // 2. Seed Suppliers & Price Links
    await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'supplier.upsert',
      p_payload: {
        id: supplierCheapId,
        name: 'Uygun Toptan',
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    });
    await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'supplier.upsert',
      p_payload: {
        id: supplierExpensiveId,
        name: 'Pahalı Toptan',
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    });

    await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'product_supplier.upsert',
      p_payload: {
        id: createUuidV7(),
        productId,
        supplierId: supplierCheapId,
        lastPurchasePriceMinor: 2800,
        isPreferred: true,
        updatedAt: nowMs,
      },
    });
    await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'product_supplier.upsert',
      p_payload: {
        id: createUuidV7(),
        productId,
        supplierId: supplierExpensiveId,
        lastPurchasePriceMinor: 3500,
        isPreferred: false,
        updatedAt: nowMs,
      },
    });

    // 3. Stock in 6 units @ 30.00 TRY (6000 milli)
    const { error: stockErr } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'stock.movement',
      p_payload: {
        movement: {
          id: createUuidV7(),
          productId,
          movementType: 'stock_in',
          quantityDeltaMilli: 6000,
          unitCostMinor: 3000,
          createdAt: nowMs,
        },
        balance: {
          currentStockMilli: 6000,
          avgCostMinor: 3000,
          updatedAt: nowMs,
        },
      },
    });
    expect(stockErr).toBeNull();

    // 4. Sell 2 units @ 50.00 TRY = 100.00 TRY (COGS = 60.00 TRY, remaining stock = 4 <= min 5)
    const { error: saleErr } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'sale.create',
      p_payload: {
        sale: {
          id: saleId,
          saleNumber: `S-${nonce}`,
          subtotalMinor: 10000,
          discountMinor: 0,
          totalMinor: 10000,
          paymentMethod: 'cash',
          paidMinor: 10000,
          changeMinor: 0,
          createdAt: nowMs,
        },
        items: [
          {
            id: saleItemId,
            productId,
            productNameSnapshot: 'Türk Kahvesi 100g',
            quantityMilli: 2000,
            unitPriceMinor: 5000,
            unitCostSnapshotMinor: 3000,
            discountMinor: 0,
            lineTotalMinor: 10000,
            vatRatePercent: 1,
          },
        ],
        payments: [{ method: 'cash', amountMinor: 10000 }],
        movements: [
          {
            id: movementId,
            productId,
            quantityDeltaMilli: -2000,
            unitCostMinor: 3000,
            currentStockMilli: 4000,
            avgCostMinor: 3000,
            createdAt: nowMs,
          },
        ],
      },
    });
    expect(saleErr).toBeNull();

    // 5. Operating expense: 10.00 TRY
    await clientA.rpc('apply_sync_operation', {
      p_operation_id: createUuidV7(),
      p_organization_id: orgA.organizationId,
      p_operation_type: 'finance.entry',
      p_payload: {
        id: expenseId,
        entryType: 'expense',
        category: 'Fatura',
        amountMinor: 1000,
        method: 'cash',
        occurredAt: nowMs,
        createdAt: nowMs,
      },
    });

    // Query all 4 AI RPCs as Tenant A
    const { data: summaryData, error: sumErr } = await clientA.rpc(
      'ai_get_sales_and_profit_summary',
      {
        p_organization_id: orgA.organizationId,
        p_period: 'daily',
      },
    );
    expect(sumErr).toBeNull();
    expect(summaryData).toMatchObject({
      period: 'daily',
      sale_count: 1,
      net_revenue_minor: 10000,
      cogs_minor: 6000,
      gross_profit_minor: 4000,
      operating_expense_minor: 1000,
      net_operating_result_minor: 3000,
    });

    const { data: topData, error: topErr } = await clientA.rpc('ai_get_top_selling_products', {
      p_organization_id: orgA.organizationId,
      p_period: 'weekly',
      p_limit: 5,
    });
    expect(topErr).toBeNull();
    expect((topData as { products: unknown[] }).products).toHaveLength(1);

    const { data: reorderData, error: reorderErr } = await clientA.rpc(
      'ai_get_critical_stock_and_reorders',
      {
        p_organization_id: orgA.organizationId,
        p_limit: 10,
      },
    );
    expect(reorderErr).toBeNull();
    expect(reorderData).toMatchObject({
      critical_count: 1,
    });
    expect((reorderData as { items: { recommended_supplier_name: string }[] }).items[0]).toMatchObject({
      recommended_supplier_name: 'Uygun Toptan',
    });

    const { data: priceData, error: priceErr } = await clientA.rpc(
      'ai_get_supplier_price_comparison',
      {
        p_organization_id: orgA.organizationId,
        p_search: 'Kahve',
        p_limit: 10,
      },
    );
    expect(priceErr).toBeNull();
    const comparisons = (priceData as { comparisons: { supplier_name: string; is_lowest_price: boolean }[] })
      .comparisons;
    expect(comparisons).toHaveLength(2);
    expect(comparisons[0]).toMatchObject({
      supplier_name: 'Uygun Toptan',
      is_lowest_price: true,
    });

    // Cross-tenant rejection check (Tenant B calling Tenant A's organization_id)
    for (const [rpcName, params] of [
      ['ai_get_sales_and_profit_summary', { p_organization_id: orgA.organizationId, p_period: 'daily' }],
      ['ai_get_top_selling_products', { p_organization_id: orgA.organizationId, p_period: 'weekly', p_limit: 5 }],
      ['ai_get_critical_stock_and_reorders', { p_organization_id: orgA.organizationId, p_limit: 10 }],
      ['ai_get_supplier_price_comparison', { p_organization_id: orgA.organizationId, p_search: null, p_limit: 10 }],
    ] as const) {
      const { error: crossErr } = await clientB.rpc(rpcName, params);
      expect(crossErr).not.toBeNull();
      expect(crossErr?.code).toBe('42501');
    }
  }, 30000);
});
