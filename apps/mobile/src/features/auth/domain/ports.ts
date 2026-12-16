import {
  type AuthenticatedUser,
  type LocalSessionSnapshot,
  type OrganizationMembership,
} from './entities';

export interface SignInCredentials {
  readonly email: string;
  readonly password: string;
}

export interface SignUpCredentials {
  readonly fullName: string;
  readonly email: string;
  readonly password: string;
}

export type SignUpOutcome =
  | { readonly kind: 'authenticated'; readonly user: AuthenticatedUser }
  | { readonly kind: 'confirmation_required'; readonly email: string };

export interface CreateOrganizationInput {
  readonly name: string;
  readonly taxOffice: string | null;
  readonly taxNumber: string | null;
}

export interface AuthGateway {
  getCurrentUser(): Promise<AuthenticatedUser | null>;
  signIn(credentials: SignInCredentials): Promise<AuthenticatedUser>;
  signInWithGoogle(): Promise<AuthenticatedUser | null>;
  signUp(credentials: SignUpCredentials): Promise<SignUpOutcome>;
  signOut(): Promise<void>;
  listActiveMemberships(): Promise<OrganizationMembership[]>;
  createOrganizationWithOwner(input: CreateOrganizationInput): Promise<OrganizationMembership>;
  subscribeAuthChanges(listener: (user: AuthenticatedUser | null) => void): () => void;
}

export interface LocalSessionRepository {
  readSessionSnapshot(userId: string): LocalSessionSnapshot | null;
  saveSessionSnapshot(params: {
    readonly user: AuthenticatedUser;
    readonly memberships: readonly OrganizationMembership[];
    readonly preferredOrganizationId?: string | null;
  }): LocalSessionSnapshot;
  setActiveOrganization(userId: string, organizationId: string): LocalSessionSnapshot;
  countUnsyncedOutboxRows(): number;
  purgeAllTenantData(): void;
}
