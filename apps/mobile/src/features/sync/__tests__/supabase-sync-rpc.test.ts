import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { SupabaseAuthGateway } from '@/features/auth/infrastructure/supabase-auth-gateway';
import { DrizzleProductRepository } from '@/features/catalog';
import { DrizzleInventoryRepository } from '@/features/inventory';
import { DrizzlePosRepository } from '@/features/pos';
import {
  DrizzleSyncOutboxRepository,
  SupabaseSyncTransport,
  SyncEngine,
} from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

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
          const bodyForResponse = status === 204 || status === 304 ? null : rawBody;
          resolve(
            new Response(bodyForResponse, {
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

function loadLocalSupabaseEnv(): { url: string; anonKey: string } {
  const envLocalPath = path.resolve(__dirname, '../../../../.env.local');
  const content = fs.readFileSync(envLocalPath, 'utf8');
  const values: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      values[line.slice(0, eqIdx).trim()] = line.slice(eqIdx + 1).trim();
    }
  }
  const url = values.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = values.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Missing local Supabase URL or anon key in .env.local');
  }
  return { url, anonKey };
}

function createIsolatedClient(env: { url: string; anonKey: string }): SupabaseClient {
  const memoryStore = new Map<string, string>();
  return createClient(env.url, env.anonKey, {
    global: { fetch: nodeHttpFetch },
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
  });
}

describe('Live Supabase Sync RPC Idempotency & Cross-Tenant Rejection (FT-06)', () => {
  jest.setTimeout(30_000);

  it('syncs offline product/stock/sale to Supabase idempotently (replay = 1 sale) and rejects cross-tenant sync', async () => {
    const env = loadLocalSupabaseEnv();
    const clientA = createIsolatedClient(env);
    const clientB = createIsolatedClient(env);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const runId = createUuidV7();
    await gatewayA.signUp({
      fullName: 'Sync Tenant A',
      email: `sync-a-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });
    await gatewayB.signUp({
      fullName: 'Sync Tenant B',
      email: `sync-b-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });

    const orgA = await gatewayA.createOrganizationWithOwner({
      name: 'Sync Market A',
      taxOffice: null,
      taxNumber: null,
    });
    await gatewayB.createOrganizationWithOwner({
      name: 'Sync Market B',
      taxOffice: null,
      taxNumber: null,
    });

    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });

      handle.db
        .insert(organizations)
        .values({
          id: orgA.organizationId,
          name: orgA.organization.name,
          taxOffice: null,
          taxNumber: null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      let clock = 1_765_000_001_000;
      const productRepo = new DrizzleProductRepository(handle.db, () => (clock += 100));
      const inventoryRepo = new DrizzleInventoryRepository(handle.db, () => (clock += 100));
      const posRepo = new DrizzlePosRepository(handle.db, () => (clock += 100));
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);

      const biscuit = productRepo.create({
        organizationId: orgA.organizationId,
        categoryId: null,
        name: 'Bisküvi',
        barcode: '8690000000012',
        sku: 'BSK-1',
        purchasePriceMinor: 800,
        salePriceMinor: 1500,
        vatRatePercent: 10,
        unit: 'pack',
        minStockMilli: 2_000,
      });

      inventoryRepo.recordMovement({
        kind: 'stock_in',
        organizationId: orgA.organizationId,
        productId: biscuit.id,
        quantityMilli: 10_000,
        unitCostMinor: 800,
      });

      const saleDetail = posRepo.completeSale({
        organizationId: orgA.organizationId,
        lines: [
          {
            productId: biscuit.id,
            productName: biscuit.name,
            barcode: biscuit.barcode,
            unit: biscuit.unit,
            vatRatePercent: biscuit.vatRatePercent,
            quantityMilli: 2_000,
            unitPriceMinor: 1500,
            lineDiscountMinor: 0,
          },
        ],
        cartDiscountMinor: 0,
        paymentMethod: 'cash',
        payments: [{ method: 'cash', amountMinor: 3000 }],
        tenderedCashMinor: 3000,
      });

      const saleOutboxRow = outboxRepo
        .listReadyForOrganization(orgA.organizationId, clock + 10_000, 50)
        .find((r) => r.operationType === 'sale.create');
      if (!saleOutboxRow) {
        throw new Error('Expected sale.create outbox row');
      }

      // 1. Flush all 3 operations (product.upsert, stock.movement, sale.create) to live Supabase
      const syncEngine = new SyncEngine({
        outboxRepo,
        transport: new SupabaseSyncTransport(clientA),
      });

      const summary = await syncEngine.syncOrganization(orgA.organizationId);
      expect(summary.processedCount).toBe(3);
      expect(summary.syncedCount).toBe(3);
      expect(summary.failedCount).toBe(0);
      expect(summary.deadLetterCount).toBe(0);

      // 2. Replay the exact same `sale.create` operation_id a second time -> already_processed!
      const replayRpc = await clientA.rpc('apply_sync_operation', {
        p_operation_id: saleOutboxRow.operationId,
        p_organization_id: orgA.organizationId,
        p_operation_type: 'sale.create',
        p_payload: JSON.parse(saleOutboxRow.payloadJson),
      });
      expect(replayRpc.error).toBeNull();
      expect(replayRpc.data).toEqual({
        status: 'already_processed',
        operation_id: saleOutboxRow.operationId,
      });

      // Verify Postgres has exactly 1 sale, 1 sale_item, and 2 stock_movements (stock_in + sale)
      const pgSales = await clientA
        .from('sales')
        .select('id, total_minor')
        .eq('organization_id', orgA.organizationId);
      expect(pgSales.data?.length).toBe(1);
      expect(pgSales.data?.[0]?.id).toBe(saleDetail.sale.id);

      const pgItems = await clientA
        .from('sale_items')
        .select('id')
        .eq('sale_id', saleDetail.sale.id);
      expect(pgItems.data?.length).toBe(1);

      const pgMovements = await clientA
        .from('stock_movements')
        .select('id, movement_type, quantity_delta_milli')
        .eq('organization_id', orgA.organizationId);
      expect(pgMovements.data?.length).toBe(2);

      // 3. Cross-tenant sync rejection: Tenant B calling apply_sync_operation for Tenant A's org
      const forgedRpc = await clientB.rpc('apply_sync_operation', {
        p_operation_id: createUuidV7(),
        p_organization_id: orgA.organizationId,
        p_operation_type: 'category.upsert',
        p_payload: { id: createUuidV7(), name: 'Yetkisiz Kategori' },
      });
      expect(forgedRpc.error).not.toBeNull();
    } finally {
      handle.close();
      await gatewayA.signOut();
      await gatewayB.signOut();
    }
  });
});
