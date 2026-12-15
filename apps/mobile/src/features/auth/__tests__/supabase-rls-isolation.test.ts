import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { SupabaseAuthGateway } from '@/features/auth/infrastructure/supabase-auth-gateway';
import { createUuidV7 } from '@/shared/domain/ids';

/**
 * `jest-expo` polyfills `globalThis.fetch` with React Native's XHR bridge, which has no
 * native socket backing in Jest. This lightweight `node:http` fetch adapter lets
 * `@supabase/supabase-js` hit the live local Supabase stack (`127.0.0.1:56321`) directly.
 */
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

interface LocalSupabaseEnv {
  readonly url: string;
  readonly anonKey: string;
}

function loadLocalSupabaseEnv(): LocalSupabaseEnv {
  const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const envKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey };
  }

  const envLocalPath = path.resolve(__dirname, '../../../../.env.local');
  if (!fs.existsSync(envLocalPath)) {
    throw new Error(
      `Missing ${envLocalPath}. Run FT-02 local environment setup before running RLS tests.`,
    );
  }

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
    throw new Error('EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY missing in .env.local');
  }
  return { url, anonKey };
}

function createIsolatedTestClient(env: LocalSupabaseEnv): SupabaseClient {
  const memoryStore = new Map<string, string>();
  return createClient(env.url, env.anonKey, {
    global: {
      fetch: nodeHttpFetch,
    },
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

describe('Live Supabase Multi-Tenant RLS Isolation & Atomic Onboarding (T-09)', () => {
  jest.setTimeout(30_000);

  it('isolates Tenant A and Tenant B across SELECT, INSERT, UPDATE, DELETE and enforces atomic RPC onboarding', async () => {
    const env = loadLocalSupabaseEnv();

    const clientA = createIsolatedTestClient(env);
    const clientB = createIsolatedTestClient(env);
    const gatewayA = new SupabaseAuthGateway(clientA);
    const gatewayB = new SupabaseAuthGateway(clientB);

    const runId = createUuidV7();
    const emailA = `tenant-a-${runId}@barkod.local`;
    const emailB = `tenant-b-${runId}@barkod.local`;

    // 1. Register two independent tenants using only the public anon key
    const signUpA = await gatewayA.signUp({
      fullName: 'Tenant A Sahibi',
      email: emailA,
      password: 'TestPassword!123',
    });
    const signUpB = await gatewayB.signUp({
      fullName: 'Tenant B Sahibi',
      email: emailB,
      password: 'TestPassword!123',
    });

    expect(signUpA.kind).toBe('authenticated');
    expect(signUpB.kind).toBe('authenticated');
    if (signUpA.kind !== 'authenticated' || signUpB.kind !== 'authenticated') {
      throw new Error('Expected immediate local session on signUp');
    }

    // 2. Direct INSERT into organizations (bypassing atomic RPC) MUST be rejected by RLS
    const directInsert = await clientA
      .from('organizations')
      .insert({ name: 'Yetkisiz Doğrudan Kayıt' })
      .select();
    expect(directInsert.error).not.toBeNull();

    // 3. Atomic RPC creates organization + active owner membership in one transaction
    const membershipA = await gatewayA.createOrganizationWithOwner({
      name: 'Bereket Market A',
      taxOffice: 'Kadıköy',
      taxNumber: '1111111111',
    });
    const membershipB = await gatewayB.createOrganizationWithOwner({
      name: 'Yıldız Kırtasiye B',
      taxOffice: 'Beşiktaş',
      taxNumber: '2222222222',
    });

    expect(membershipA.role).toBe('owner');
    expect(membershipA.organization.currency).toBe('TRY');
    expect(membershipB.role).toBe('owner');

    const orgAId = membershipA.organizationId;
    const orgBId = membershipB.organizationId;

    // Seed an idempotency operation for each tenant
    const opAId = `op-a-${runId}`;
    const opBId = `op-b-${runId}`;

    const insertOpA = await clientA.from('processed_operations').insert({
      operation_id: opAId,
      organization_id: orgAId,
      operation_type: 'sale.completed',
    });
    expect(insertOpA.error).toBeNull();

    const insertOpB = await clientB.from('processed_operations').insert({
      operation_id: opBId,
      organization_id: orgBId,
      operation_type: 'sale.completed',
    });
    expect(insertOpB.error).toBeNull();

    // -----------------------------------------------------------------------
    // 4. Cross-tenant SELECT probes (Tenant A attempting to read Tenant B)
    // -----------------------------------------------------------------------
    const selectOrgBById = await clientA
      .from('organizations')
      .select('*')
      .eq('id', orgBId);
    expect(selectOrgBById.error).toBeNull();
    expect(selectOrgBById.data).toEqual([]);

    const listAllOrgsAsA = await clientA
      .from('organizations')
      .select('id', { count: 'exact' });
    expect(listAllOrgsAsA.error).toBeNull();
    expect(listAllOrgsAsA.count).toBe(1);
    expect(listAllOrgsAsA.data?.map((r) => r.id)).toEqual([orgAId]);

    const selectMembersBAsA = await clientA
      .from('organization_members')
      .select('*')
      .eq('organization_id', orgBId);
    expect(selectMembersBAsA.error).toBeNull();
    expect(selectMembersBAsA.data).toEqual([]);

    const selectOpsBAsA = await clientA
      .from('processed_operations')
      .select('*')
      .eq('organization_id', orgBId);
    expect(selectOpsBAsA.error).toBeNull();
    expect(selectOpsBAsA.data).toEqual([]);

    const selectProfileBAsA = await clientA
      .from('profiles')
      .select('*')
      .eq('id', signUpB.user.id);
    expect(selectProfileBAsA.error).toBeNull();
    expect(selectProfileBAsA.data).toEqual([]);

    // -----------------------------------------------------------------------
    // 5. Cross-tenant INSERT / UPDATE / DELETE probes (Tenant A -> Tenant B)
    // -----------------------------------------------------------------------
    const updateOrgBAsA = await clientA
      .from('organizations')
      .update({ name: 'HACKED BY A' })
      .eq('id', orgBId)
      .select();
    expect(updateOrgBAsA.data ?? []).toEqual([]);

    const deleteOrgBAsA = await clientA
      .from('organizations')
      .delete()
      .eq('id', orgBId)
      .select();
    expect(deleteOrgBAsA.data ?? []).toEqual([]);

    const selfInjectIntoOrgB = await clientA.from('organization_members').insert({
      organization_id: orgBId,
      user_id: signUpA.user.id,
      role: 'owner',
      status: 'active',
    });
    expect(selfInjectIntoOrgB.error).not.toBeNull();

    const escalateMemberBAsA = await clientA
      .from('organization_members')
      .update({ status: 'suspended' })
      .eq('organization_id', orgBId)
      .select();
    expect(escalateMemberBAsA.data ?? []).toEqual([]);

    const injectOpIntoOrgB = await clientA.from('processed_operations').insert({
      operation_id: `forged-${runId}`,
      organization_id: orgBId,
      operation_type: 'sale.completed',
    });
    expect(injectOpIntoOrgB.error).not.toBeNull();

    // Append-only guarantee: even Tenant A cannot delete or mutate its own processed_operations
    const deleteOwnOpA = await clientA
      .from('processed_operations')
      .delete()
      .eq('operation_id', opAId)
      .select();
    expect(deleteOwnOpA.data ?? []).toEqual([]);

    // Confirm Tenant B's organization remains completely intact
    const verifyOrgBAsB = await clientB
      .from('organizations')
      .select('id, name')
      .eq('id', orgBId)
      .single();
    expect(verifyOrgBAsB.error).toBeNull();
    expect(verifyOrgBAsB.data?.name).toBe('Yıldız Kırtasiye B');

    await gatewayA.signOut();
    await gatewayB.signOut();
  });
});
