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

describe('Live Supabase Inventory & POS RLS Isolation + Immutability (FT-04)', () => {
  jest.setTimeout(30_000);

  it('isolates inventory_balances, stock_movements, and sales between Tenant A and Tenant B and enforces append-only immutability', async () => {
    const env = loadLocalSupabaseEnv();
    const clientA = createIsolatedClient(env);
    const clientB = createIsolatedClient(env);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const runId = createUuidV7();
    await gatewayA.signUp({
      fullName: 'POS Tenant A',
      email: `pos-a-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });
    await gatewayB.signUp({
      fullName: 'POS Tenant B',
      email: `pos-b-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });

    await gatewayA.createOrganizationWithOwner({
      name: 'Kasa A',
      taxOffice: null,
      taxNumber: null,
    });
    const orgB = await gatewayB.createOrganizationWithOwner({
      name: 'Kasa B',
      taxOffice: null,
      taxNumber: null,
    });

    const prodB = await clientB
      .from('products')
      .insert({
        organization_id: orgB.organizationId,
        name: 'Çay B',
        sale_price_minor: 5000,
      })
      .select()
      .single();
    expect(prodB.error).toBeNull();
    const prodBId = prodB.data?.id as string;

    const balB = await clientB
      .from('inventory_balances')
      .insert({
        organization_id: orgB.organizationId,
        product_id: prodBId,
        current_stock_milli: 10_000,
        avg_cost_minor: 3000,
      })
      .select()
      .single();
    expect(balB.error).toBeNull();

    const movB = await clientB
      .from('stock_movements')
      .insert({
        organization_id: orgB.organizationId,
        product_id: prodBId,
        movement_type: 'stock_in',
        quantity_delta_milli: 10_000,
        unit_cost_minor: 3000,
      })
      .select()
      .single();
    expect(movB.error).toBeNull();

    const saleB = await clientB
      .from('sales')
      .insert({
        organization_id: orgB.organizationId,
        sale_number: `S-TEST-${runId.slice(-6)}`,
        subtotal_minor: 5000,
        discount_minor: 0,
        total_minor: 5000,
        payment_method: 'cash',
        paid_minor: 5000,
        change_minor: 0,
      })
      .select()
      .single();
    expect(saleB.error).toBeNull();
    const saleBId = saleB.data?.id as string;

    // Tenant A cannot read Tenant B's inventory_balances, stock_movements, or sales
    expect(
      (await clientA.from('inventory_balances').select('*').eq('organization_id', orgB.organizationId))
        .data,
    ).toEqual([]);
    expect(
      (await clientA.from('stock_movements').select('*').eq('organization_id', orgB.organizationId))
        .data,
    ).toEqual([]);
    expect((await clientA.from('sales').select('*').eq('id', saleBId)).data).toEqual([]);

    // Tenant A cannot insert into Tenant B's tables
    expect(
      (
        await clientA.from('sales').insert({
          organization_id: orgB.organizationId,
          sale_number: `FORGED-${runId.slice(-6)}`,
          subtotal_minor: 100,
          total_minor: 100,
          payment_method: 'cash',
          paid_minor: 100,
        })
      ).error,
    ).not.toBeNull();

    // Tenant A cannot mutate or delete Tenant B's balances or sales
    expect(
      (
        await clientA
          .from('inventory_balances')
          .update({ current_stock_milli: 999_000 })
          .eq('organization_id', orgB.organizationId)
          .select()
      ).data ?? [],
    ).toEqual([]);

    // Append-only / immutability: even Tenant B cannot delete its own stock_movement or edit completed sale total
    expect(
      (await clientB.from('stock_movements').delete().eq('id', movB.data?.id).select()).data ?? [],
    ).toEqual([]);
    expect(
      (await clientB.from('sales').update({ total_minor: 1 }).eq('id', saleBId).select()).error,
    ).not.toBeNull();

    await gatewayA.signOut();
    await gatewayB.signOut();
  });
});
