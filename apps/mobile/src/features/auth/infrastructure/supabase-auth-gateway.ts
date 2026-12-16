import { type SupabaseClient, type User } from '@supabase/supabase-js';
import { z } from 'zod';

import { parseOAuthCallbackUrl } from '@/features/auth/domain/oauth-callback';
import {
  type AuthenticatedUser,
  type OrganizationMembership,
  type OrganizationSummary,
} from '@/features/auth/domain/entities';
import {
  type AuthGateway,
  type CreateOrganizationInput,
  type SignInCredentials,
  type SignUpCredentials,
  type SignUpOutcome,
} from '@/features/auth/domain/ports';

const memberRoleSchema = z.enum(['owner', 'manager', 'cashier']);
const memberStatusSchema = z.enum(['active', 'invited', 'suspended']);

const organizationRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tax_office: z.string().nullable().optional(),
  tax_number: z.string().nullable().optional(),
  currency: z.string().min(3),
  timezone: z.string().min(2),
  created_at: z.string(),
  updated_at: z.string(),
});

const membershipRowSchema = z.object({
  id: z.string().min(1),
  organization_id: z.string().min(1),
  user_id: z.string().min(1),
  role: memberRoleSchema,
  status: memberStatusSchema,
  created_at: z.string(),
  updated_at: z.string(),
});

const createOrganizationRpcResponseSchema = z.object({
  organization: organizationRowSchema,
  membership: membershipRowSchema,
});

const joinedMembershipRowSchema = membershipRowSchema.extend({
  organizations: organizationRowSchema,
});

function parseIsoTimestampMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function mapAuthUser(user: User): AuthenticatedUser {
  const metaFullName =
    typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
  return {
    id: user.id,
    email: user.email ?? '',
    fullName: metaFullName,
  };
}

function mapOrganizationRow(row: z.infer<typeof organizationRowSchema>): OrganizationSummary {
  return {
    id: row.id,
    name: row.name,
    taxOffice: row.tax_office ?? null,
    taxNumber: row.tax_number ?? null,
    currency: row.currency,
    timezone: row.timezone,
    createdAt: parseIsoTimestampMs(row.created_at),
    updatedAt: parseIsoTimestampMs(row.updated_at),
  };
}

function translateSupabaseError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-posta veya şifre hatalı. Bilgilerinizi kontrol edip tekrar deneyin.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Bu e-posta adresiyle kayıtlı bir hesap zaten var.';
  }
  if (lower.includes('email not confirmed')) {
    return 'E-posta adresiniz henüz doğrulanmamış. Lütfen gelen kutunuzu kontrol edin.';
  }
  if (lower.includes('network request failed') || lower.includes('failed to fetch')) {
    return 'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.';
  }
  if (lower.includes('password should be at least')) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  if (lower.includes('tax_number')) {
    return 'Vergi / T.C. Kimlik numarası 10 veya 11 haneli rakam olmalıdır.';
  }
  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('validation_failed')
  ) {
    return 'Google ile giriş bu sunucuda henüz etkinleştirilmemiş. Lütfen e-posta ile giriş yapın veya Supabase Auth ayarlarından Google sağlayıcısını açın.';
  }
  return 'İşlem tamamlanamadı. Lütfen bilgilerinizi kontrol edip tekrar deneyin.';
}

export interface GoogleOAuthDriver {
  readonly getRedirectUri: () => string;
  readonly openAuthSession: (
    url: string,
    redirectUrl: string,
  ) => Promise<{ readonly type: string; readonly url?: string }>;
}

function getDefaultGoogleOAuthDriver(): GoogleOAuthDriver {
  return {
    getRedirectUri: () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { makeRedirectUri } = require('expo-auth-session') as {
        makeRedirectUri: (opts: { scheme: string; path: string }) => string;
      };
      return makeRedirectUri({ scheme: 'ortak', path: 'auth/callback' });
    },
    openAuthSession: async (url: string, redirectUrl: string) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const WebBrowser = require('expo-web-browser') as {
        maybeCompleteAuthSession?: () => void;
        openAuthSessionAsync: (
          authUrl: string,
          returnUrl: string,
        ) => Promise<{ type: string; url?: string }>;
      };
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Linking } = require('react-native') as {
        Linking: {
          addEventListener: (
            type: 'url',
            handler: (event: { url: string }) => void,
          ) => { remove: () => void };
        };
      };

      WebBrowser.maybeCompleteAuthSession?.();

      let capturedCallbackUrl: string | undefined;
      const subscription = Linking.addEventListener('url', (event) => {
        if (event.url && event.url.startsWith(redirectUrl)) {
          capturedCallbackUrl = event.url;
        }
      });

      try {
        const result = await WebBrowser.openAuthSessionAsync(url, redirectUrl);
        if (result.type === 'success' && result.url) {
          return result;
        }
        if (capturedCallbackUrl) {
          return { type: 'success', url: capturedCallbackUrl };
        }
        return result;
      } finally {
        subscription.remove();
      }
    },
  };
}

export class SupabaseAuthGateway implements AuthGateway {
  private readonly client: SupabaseClient;
  private readonly googleDriver: GoogleOAuthDriver;

  constructor(client: SupabaseClient, googleDriver?: GoogleOAuthDriver) {
    this.client = client;
    this.googleDriver = googleDriver ?? getDefaultGoogleOAuthDriver();
  }

  async getCurrentUser(): Promise<AuthenticatedUser | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }
    if (!data.session?.user) {
      return null;
    }
    return mapAuthUser(data.session.user);
  }

  async signIn(credentials: SignInCredentials): Promise<AuthenticatedUser> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: credentials.email.trim(),
      password: credentials.password,
    });
    if (error || !data.user) {
      throw new Error(translateSupabaseError(error?.message ?? 'Giriş yapılamadı.'));
    }
    return mapAuthUser(data.user);
  }

  async signInWithGoogle(): Promise<AuthenticatedUser | null> {
    const redirectTo = this.googleDriver.getRedirectUri();
    const { data, error } = await this.client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
      },
    });

    if (error || !data?.url) {
      throw new Error(translateSupabaseError(error?.message ?? 'Google ile giriş başlatılamadı.'));
    }

    const result = await this.googleDriver.openAuthSession(data.url, redirectTo);
    if (result.type !== 'success' || !result.url) {
      return null;
    }

    const callback = parseOAuthCallbackUrl(result.url);
    if (callback.kind === 'error') {
      throw new Error(translateSupabaseError(callback.message));
    }

    if (callback.kind === 'code') {
      const { data: exchangeData, error: exchangeError } =
        await this.client.auth.exchangeCodeForSession(callback.code);
      if (exchangeError || !exchangeData.user) {
        throw new Error(
          translateSupabaseError(exchangeError?.message ?? 'Google oturumu doğrulanamadı.'),
        );
      }
      return mapAuthUser(exchangeData.user);
    }

    const { data: sessionData, error: sessionError } = await this.client.auth.setSession({
      access_token: callback.accessToken,
      refresh_token: callback.refreshToken,
    });
    if (sessionError || !sessionData.user) {
      throw new Error(
        translateSupabaseError(sessionError?.message ?? 'Google oturumu oluşturulamadı.'),
      );
    }
    return mapAuthUser(sessionData.user);
  }

  async signUp(credentials: SignUpCredentials): Promise<SignUpOutcome> {
    const cleanEmail = credentials.email.trim();
    const { data, error } = await this.client.auth.signUp({
      email: cleanEmail,
      password: credentials.password,
      options: {
        data: {
          full_name: credentials.fullName.trim(),
        },
      },
    });

    if (error || !data.user) {
      throw new Error(translateSupabaseError(error?.message ?? 'Kayıt oluşturulamadı.'));
    }

    if (!data.session) {
      return {
        kind: 'confirmation_required',
        email: cleanEmail,
      };
    }

    return {
      kind: 'authenticated',
      user: mapAuthUser(data.user),
    };
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }
  }

  async listActiveMemberships(): Promise<OrganizationMembership[]> {
    const { data: sessionData, error: sessionError } = await this.client.auth.getSession();
    if (sessionError) {
      throw new Error(translateSupabaseError(sessionError.message));
    }
    const userId = sessionData.session?.user.id;
    if (!userId) {
      return [];
    }

    const { data, error } = await this.client
      .from('organization_members')
      .select(
        'id, organization_id, user_id, role, status, created_at, updated_at, organizations!inner(id, name, tax_office, tax_number, currency, timezone, created_at, updated_at)',
      )
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: true });

    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }

    const parsedRows = z.array(joinedMembershipRowSchema).parse(data ?? []);
    return parsedRows.map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      userId: row.user_id,
      role: row.role,
      status: row.status,
      createdAt: parseIsoTimestampMs(row.created_at),
      updatedAt: parseIsoTimestampMs(row.updated_at),
      organization: mapOrganizationRow(row.organizations),
    }));
  }

  async createOrganizationWithOwner(
    input: CreateOrganizationInput,
  ): Promise<OrganizationMembership> {
    const { data, error } = await this.client.rpc('create_organization_with_owner', {
      p_name: input.name.trim(),
      p_tax_office: input.taxOffice?.trim() || null,
      p_tax_number: input.taxNumber?.trim() || null,
      p_currency: 'TRY',
      p_timezone: 'Europe/Istanbul',
    });

    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }

    const parsed = createOrganizationRpcResponseSchema.parse(data);
    return {
      id: parsed.membership.id,
      organizationId: parsed.membership.organization_id,
      userId: parsed.membership.user_id,
      role: parsed.membership.role,
      status: parsed.membership.status,
      createdAt: parseIsoTimestampMs(parsed.membership.created_at),
      updatedAt: parseIsoTimestampMs(parsed.membership.updated_at),
      organization: mapOrganizationRow(parsed.organization),
    };
  }

  subscribeAuthChanges(listener: (user: AuthenticatedUser | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      listener(session?.user ? mapAuthUser(session.user) : null);
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }
}
