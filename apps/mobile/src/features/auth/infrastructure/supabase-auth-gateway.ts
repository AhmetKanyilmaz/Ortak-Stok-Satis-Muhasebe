import { type SupabaseClient, type User } from '@supabase/supabase-js';
import { z } from 'zod';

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
  return 'İşlem tamamlanamadı. Lütfen bilgilerinizi kontrol edip tekrar deneyin.';
}

export class SupabaseAuthGateway implements AuthGateway {
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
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
