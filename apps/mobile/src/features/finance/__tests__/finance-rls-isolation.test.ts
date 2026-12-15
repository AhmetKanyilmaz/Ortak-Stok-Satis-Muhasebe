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

describe('FT-07 Finance & Customers Supabase RLS Isolation & Sync RPC', () => {
  const { url, anonKey } = readLocalSupabaseEnv();

  it('isolates customers, customer_collections, and finance_entries across tenants and enforces idempotency', async () => {
    const nonce = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const clientA = createTestClient(url, anonKey);
    const clientB = createTestClient(url, anonKey);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const signUpA = await gatewayA.signUp({
      email: `ft07-tenant-a-${nonce}@example.com`,
      password: 'TestPassword123!',
      fullName: 'Tenant A Finance',
    });
    if (signUpA.kind !== 'authenticated') {
      throw new Error('Expected Tenant A signUp to authenticate immediately.');
    }
    const orgA = await gatewayA.createOrganizationWithOwner({
      name: `Finans A ${nonce}`,
      taxOffice: null,
      taxNumber: null,
    });

    const signUpB = await gatewayB.signUp({
      email: `ft07-tenant-b-${nonce}@example.com`,
      password: 'TestPassword123!',
      fullName: 'Tenant B Finance',
    });
    if (signUpB.kind !== 'authenticated') {
      throw new Error('Expected Tenant B signUp to authenticate immediately.');
    }
    const orgB = await gatewayB.createOrganizationWithOwner({
      name: `Finans B ${nonce}`,
      taxOffice: null,
      taxNumber: null,
    });

    expect(signUpA.user.id).not.toBe(signUpB.user.id);
    expect(orgA.organizationId).not.toBe(orgB.organizationId);

    const customerId = createUuidV7();
    const collectionId = createUuidV7();
    const financeEntryId = createUuidV7();
    const nowMs = Date.now();

    // Sync customer.upsert for Tenant A
    const custOpId = createUuidV7();
    const { data: custRpcData, error: custRpcErr } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: custOpId,
      p_organization_id: orgA.organizationId,
      p_operation_type: 'customer.upsert',
      p_payload: {
        id: customerId,
        name: 'Veresiye Müşterisi A',
        phone: '05320001122',
        isArchived: false,
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    });
    expect(custRpcErr).toBeNull();
    expect(custRpcData).toMatchObject({ status: 'applied' });

    // Sync customer.collection for Tenant A
    const colOpId = createUuidV7();
    const { data: colRpcData, error: colRpcErr } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: colOpId,
      p_organization_id: orgA.organizationId,
      p_operation_type: 'customer.collection',
      p_payload: {
        id: collectionId,
        customerId,
        amountMinor: 5000,
        method: 'cash',
        collectedAt: nowMs,
        createdAt: nowMs,
      },
    });
    expect(colRpcErr).toBeNull();
    expect(colRpcData).toMatchObject({ status: 'applied' });

    // Sync finance.entry twice (idempotency check)
    const finOpId = createUuidV7();
    const finPayload = {
      id: financeEntryId,
      entryType: 'expense',
      category: 'Kira',
      amountMinor: 120000,
      method: 'bank_transfer',
      occurredAt: nowMs,
      createdAt: nowMs,
    };
    const { data: finRpc1, error: finErr1 } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: finOpId,
      p_organization_id: orgA.organizationId,
      p_operation_type: 'finance.entry',
      p_payload: finPayload,
    });
    expect(finErr1).toBeNull();
    expect(finRpc1).toMatchObject({ status: 'applied' });

    const { data: finRpc2, error: finErr2 } = await clientA.rpc('apply_sync_operation', {
      p_operation_id: finOpId,
      p_organization_id: orgA.organizationId,
      p_operation_type: 'finance.entry',
      p_payload: finPayload,
    });
    expect(finErr2).toBeNull();
    expect(finRpc2).toMatchObject({ status: 'already_processed' });

    // Tenant B cannot read Tenant A's customers, collections, or finance entries
    const { data: bCust } = await clientB
      .from('customers')
      .select('id')
      .eq('organization_id', orgA.organizationId);
    expect(bCust ?? []).toHaveLength(0);

    const { data: bCol } = await clientB
      .from('customer_collections')
      .select('id')
      .eq('organization_id', orgA.organizationId);
    expect(bCol ?? []).toHaveLength(0);

    const { data: bFin } = await clientB
      .from('finance_entries')
      .select('id')
      .eq('organization_id', orgA.organizationId);
    expect(bFin ?? []).toHaveLength(0);

    // Tenant B cannot insert into Tenant A
    const { error: bInsertErr } = await clientB.from('finance_entries').insert({
      id: createUuidV7(),
      organization_id: orgA.organizationId,
      entry_type: 'income',
      category: 'Hack',
      amount_minor: 100,
      method: 'cash',
    });
    expect(bInsertErr).not.toBeNull();

    // Append-only: Tenant A cannot DELETE finance_entries or customer_collections
    await clientA.from('finance_entries').delete().eq('id', financeEntryId);
    const { data: finStillThere } = await clientA
      .from('finance_entries')
      .select('id')
      .eq('id', financeEntryId);
    expect(finStillThere ?? []).toHaveLength(1);

    await clientA.from('customer_collections').delete().eq('id', collectionId);
    const { data: colStillThere } = await clientA
      .from('customer_collections')
      .select('id')
      .eq('id', collectionId);
    expect(colStillThere ?? []).toHaveLength(1);
  }, 30000);
});
