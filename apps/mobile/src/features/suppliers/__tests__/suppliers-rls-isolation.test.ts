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

describe('Live Supabase Suppliers, Purchase Orders & Payments RLS Isolation (FT-05)', () => {
  jest.setTimeout(30_000);

  it('isolates suppliers, purchase_orders, and supplier_payments between Tenant A and Tenant B', async () => {
    const env = loadLocalSupabaseEnv();
    const clientA = createIsolatedClient(env);
    const clientB = createIsolatedClient(env);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const runId = createUuidV7();
    await gatewayA.signUp({
      fullName: 'Tedarik Tenant A',
      email: `sup-a-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });
    await gatewayB.signUp({
      fullName: 'Tedarik Tenant B',
      email: `sup-b-${runId}@barkod.local`,
      password: 'TestPassword!123',
    });

    await gatewayA.createOrganizationWithOwner({
      name: 'Firma A',
      taxOffice: null,
      taxNumber: null,
    });
    const orgB = await gatewayB.createOrganizationWithOwner({
      name: 'Firma B',
      taxOffice: null,
      taxNumber: null,
    });

    const supB = await clientB
      .from('suppliers')
      .insert({
        organization_id: orgB.organizationId,
        name: 'Toptancı B',
      })
      .select()
      .single();
    expect(supB.error).toBeNull();
    const supBId = supB.data?.id as string;

    const poB = await clientB
      .from('purchase_orders')
      .insert({
        organization_id: orgB.organizationId,
        supplier_id: supBId,
        order_number: `PO-TEST-${runId.slice(-6)}`,
        status: 'ordered',
        total_minor: 50_000,
      })
      .select()
      .single();
    expect(poB.error).toBeNull();

    const payB = await clientB
      .from('supplier_payments')
      .insert({
        organization_id: orgB.organizationId,
        supplier_id: supBId,
        amount_minor: 10_000,
        method: 'bank_transfer',
      })
      .select()
      .single();
    expect(payB.error).toBeNull();

    // Tenant A cannot read Tenant B's suppliers, purchase_orders, or supplier_payments
    expect(
      (await clientA.from('suppliers').select('*').eq('organization_id', orgB.organizationId)).data,
    ).toEqual([]);
    expect(
      (
        await clientA
          .from('purchase_orders')
          .select('*')
          .eq('organization_id', orgB.organizationId)
      ).data,
    ).toEqual([]);
    expect(
      (
        await clientA
          .from('supplier_payments')
          .select('*')
          .eq('organization_id', orgB.organizationId)
      ).data,
    ).toEqual([]);

    // Tenant A cannot insert, update, or delete Tenant B's records
    expect(
      (
        await clientA.from('suppliers').insert({
          organization_id: orgB.organizationId,
          name: 'Yetkisiz Tedarikçi',
        })
      ).error,
    ).not.toBeNull();

    expect(
      (
        await clientA
          .from('suppliers')
          .update({ name: 'HACKED' })
          .eq('id', supBId)
          .select()
      ).data ?? [],
    ).toEqual([]);

    expect(
      (await clientA.from('suppliers').delete().eq('id', supBId).select()).data ?? [],
    ).toEqual([]);

    // Append-only: even Tenant B cannot delete its own supplier_payments
    expect(
      (await clientB.from('supplier_payments').delete().eq('id', payB.data?.id).select()).data ??
        [],
    ).toEqual([]);

    await gatewayA.signOut();
    await gatewayB.signOut();
  });
});
