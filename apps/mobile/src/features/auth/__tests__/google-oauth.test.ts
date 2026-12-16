import { type SupabaseClient } from '@supabase/supabase-js';

import { createAuthSessionStore, type AuthGateway } from '@/features/auth';
import { parseOAuthCallbackUrl } from '@/features/auth/domain/oauth-callback';
import { DrizzleLocalSessionRepository } from '@/features/auth/infrastructure/drizzle-local-session-repository';
import {
  type GoogleOAuthDriver,
  SupabaseAuthGateway,
} from '@/features/auth/infrastructure/supabase-auth-gateway';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';

describe('Google OAuth (PKCE) & First-Time Org Bootstrap', () => {
  it('parses PKCE code, token fragments, and OAuth errors from callback URLs', () => {
    expect(parseOAuthCallbackUrl('ortak://auth/callback?code=pkce-code-123')).toEqual({
      kind: 'code',
      code: 'pkce-code-123',
    });

    expect(
      parseOAuthCallbackUrl(
        'ortak://auth/callback#access_token=acc-1&refresh_token=ref-1&token_type=bearer',
      ),
    ).toEqual({
      kind: 'tokens',
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
    });

    expect(
      parseOAuthCallbackUrl('ortak://auth/callback?error=access_denied&error_description=User+denied'),
    ).toEqual({
      kind: 'error',
      message: 'User denied',
    });

    expect(parseOAuthCallbackUrl('ortak://auth/callback').kind).toBe('error');
  });

  it('handles cancellation silently, translates disabled provider in Turkish, and exchanges PKCE code', async () => {
    const cancelDriver: GoogleOAuthDriver = {
      getRedirectUri: () => 'ortak://auth/callback',
      openAuthSession: async () => ({ type: 'cancel' }),
    };

    const okClient = {
      auth: {
        signInWithOAuth: async () => ({
          data: { url: 'https://accounts.google.com/o/oauth2/v2/auth?code_challenge=abc' },
          error: null,
        }),
        exchangeCodeForSession: async () => ({
          data: {
            user: {
              id: 'google-user-1',
              email: 'ahmet@gmail.com',
              user_metadata: { full_name: 'Ahmet Emirhan' },
            },
          },
          error: null,
        }),
      },
    } as unknown as SupabaseClient;

    const cancelledGateway = new SupabaseAuthGateway(okClient, cancelDriver);
    expect(await cancelledGateway.signInWithGoogle()).toBeNull();

    const disabledClient = {
      auth: {
        signInWithOAuth: async () => ({
          data: { url: null },
          error: { message: 'Unsupported provider: provider is not enabled' },
        }),
      },
    } as unknown as SupabaseClient;
    const disabledGateway = new SupabaseAuthGateway(disabledClient, cancelDriver);
    await expect(disabledGateway.signInWithGoogle()).rejects.toThrow(
      'Google ile giriş bu sunucuda henüz etkinleştirilmemiş',
    );

    const successDriver: GoogleOAuthDriver = {
      getRedirectUri: () => 'ortak://auth/callback',
      openAuthSession: async () => ({
        type: 'success',
        url: 'ortak://auth/callback?code=pkce-xyz',
      }),
    };
    const successGateway = new SupabaseAuthGateway(okClient, successDriver);
    const user = await successGateway.signInWithGoogle();
    expect(user).toEqual({
      id: 'google-user-1',
      email: 'ahmet@gmail.com',
      fullName: 'Ahmet Emirhan',
    });
  });

  it('routes first-time Google user to needs_organization and returning Google user to authenticated', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });
      const localSessionRepo = new DrizzleLocalSessionRepository(handle.db);

      const nowMs = Date.now();
      const firstTimeGateway: AuthGateway = {
        getCurrentUser: async () => null,
        signIn: async () => {
          throw new Error('unused');
        },
        signInWithGoogle: async () => ({
          id: 'g-user-1',
          email: 'yeni@gmail.com',
          fullName: 'Yeni Kullanıcı',
        }),
        signUp: async () => {
          throw new Error('unused');
        },
        signOut: async () => undefined,
        listActiveMemberships: async () => [],
        createOrganizationWithOwner: async (input) => ({
          id: 'mem-1',
          organizationId: 'org-1',
          userId: 'g-user-1',
          role: 'owner',
          status: 'active',
          createdAt: nowMs,
          updatedAt: nowMs,
          organization: {
            id: 'org-1',
            name: input.name,
            taxOffice: input.taxOffice,
            taxNumber: input.taxNumber,
            currency: 'TRY',
            timezone: 'Europe/Istanbul',
            createdAt: nowMs,
            updatedAt: nowMs,
          },
        }),
        subscribeAuthChanges: () => () => undefined,
      };

      const store = createAuthSessionStore({ authGateway: firstTimeGateway, localSessionRepo });
      const ok = await store.getState().signInWithGoogle();
      expect(ok).toBe(true);
      expect(store.getState().stage).toBe('needs_organization');
      expect(store.getState().user?.fullName).toBe('Yeni Kullanıcı');

      const created = await store.getState().createBusiness({
        name: 'Ortak Bakkal',
        taxOffice: null,
        taxNumber: null,
      });
      expect(created).toBe(true);
      expect(store.getState().stage).toBe('authenticated');
      expect(store.getState().activeOrganization?.name).toBe('Ortak Bakkal');
    } finally {
      handle.close();
    }
  });
});
