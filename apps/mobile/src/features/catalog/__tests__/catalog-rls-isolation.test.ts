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

describe('Live Supabase Categories & Products RLS Isolation (FT-03)', () => {
  jest.setTimeout(30_000);

  it('prevents Tenant A from reading, inserting, updating, deleting, or referencing Tenant B categories & products', async () => {
    const env = loadLocalSupabaseEnv();
    const clientA = createIsolatedClient(env);
    const clientB = createIsolatedClient(env);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const runId = createUuidV7();
    await gatewayA.signUp({
      fullName: 'Katalog Tenant A',
      email: `cat-a-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });
    await gatewayB.signUp({
      fullName: 'Katalog Tenant B',
      email: `cat-b-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });

    const orgA = await gatewayA.createOrganizationWithOwner({
      name: 'Market A',
      taxOffice: null,
      taxNumber: null,
    });
    const orgB = await gatewayB.createOrganizationWithOwner({
      name: 'Market B',
      taxOffice: null,
      taxNumber: null,
    });

    // Tenant B inserts a category and product
    const catBInsert = await clientB
      .from('categories')
      .insert({ organization_id: orgB.organizationId, name: 'İçecekler B' })
      .select()
      .single();
    expect(catBInsert.error).toBeNull();
    const catBId = catBInsert.data?.id as string;

    const prodBInsert = await clientB
      .from('products')
      .insert({
        organization_id: orgB.organizationId,
        category_id: catBId,
        name: 'Su 0.5L B',
        barcode: '8690000000018',
        purchase_price_minor: 300,
        sale_price_minor: 500,
        vat_rate_percent: 1,
        unit: 'piece',
        min_stock_milli: 10_000,
      })
      .select()
      .single();
    expect(prodBInsert.error).toBeNull();
    const prodBId = prodBInsert.data?.id as string;

    // Tenant A cannot SELECT Tenant B's categories or products
    const selectCatsAsA = await clientA.from('categories').select('*').eq('organization_id', orgB.organizationId);
    expect(selectCatsAsA.error).toBeNull();
    expect(selectCatsAsA.data).toEqual([]);

    const selectProdsAsA = await clientA.from('products').select('*').eq('id', prodBId);
    expect(selectProdsAsA.error).toBeNull();
    expect(selectProdsAsA.data).toEqual([]);

    // Tenant A cannot INSERT into Tenant B's org
    const insertProdIntoB = await clientA.from('products').insert({
      organization_id: orgB.organizationId,
      name: 'Yetkisiz Ürün',
      sale_price_minor: 100,
    });
    expect(insertProdIntoB.error).not.toBeNull();

    // Tenant A cannot reference Tenant B's category_id inside Tenant A's product (composite FK)
    const crossTenantFk = await clientA.from('products').insert({
      organization_id: orgA.organizationId,
      category_id: catBId,
      name: 'Çapraz Kategori İhlali',
      sale_price_minor: 100,
    });
    expect(crossTenantFk.error).not.toBeNull();

    // Tenant A cannot UPDATE or DELETE Tenant B's product
    const updateProdBAsA = await clientA
      .from('products')
      .update({ sale_price_minor: 1 })
      .eq('id', prodBId)
      .select();
    expect(updateProdBAsA.data ?? []).toEqual([]);

    const deleteProdBAsA = await clientA
      .from('products')
      .delete()
      .eq('id', prodBId)
      .select();
    expect(deleteProdBAsA.data ?? []).toEqual([]);

    // Tenant A can use the same barcode in its own org independently
    const prodAInsert = await clientA
      .from('products')
      .insert({
        organization_id: orgA.organizationId,
        name: 'Su 0.5L A',
        barcode: '8690000000018',
        sale_price_minor: 600,
      })
      .select()
      .single();
    expect(prodAInsert.error).toBeNull();

    await gatewayA.signOut();
    await gatewayB.signOut();
  });
});
