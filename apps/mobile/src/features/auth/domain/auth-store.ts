import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  type AuthenticatedUser,
  type MemberRole,
  type OrganizationMembership,
  type OrganizationSummary,
} from './entities';
import {
  type AuthGateway,
  type CreateOrganizationInput,
  type LocalSessionRepository,
  type SignInCredentials,
  type SignUpCredentials,
  type SignUpOutcome,
} from './ports';

export type AuthStage =
  | 'hydrating'
  | 'unauthenticated'
  | 'needs_organization'
  | 'authenticated';

export interface AuthSessionState {
  readonly stage: AuthStage;
  readonly user: AuthenticatedUser | null;
  readonly memberships: readonly OrganizationMembership[];
  readonly activeOrganizationId: string | null;
  readonly activeOrganization: OrganizationSummary | null;
  readonly activeRole: MemberRole | null;
  readonly isSubmitting: boolean;
  readonly errorMessage: string | null;
  readonly infoMessage: string | null;
}

export interface AuthSessionActions {
  hydrate(): Promise<void>;
  signIn(credentials: SignInCredentials): Promise<boolean>;
  signInWithGoogle(): Promise<boolean>;
  signUp(credentials: SignUpCredentials): Promise<SignUpOutcome | null>;
  createBusiness(input: CreateOrganizationInput): Promise<boolean>;
  switchOrganization(organizationId: string): void;
  signOut(): Promise<boolean>;
  clearMessages(): void;
}

export type AuthStoreState = AuthSessionState & AuthSessionActions;

export type AuthStore = StoreApi<AuthStoreState>;

function resolveActiveMembership(
  memberships: readonly OrganizationMembership[],
  activeOrganizationId: string | null,
): OrganizationMembership | null {
  if (memberships.length === 0) {
    return null;
  }
  if (activeOrganizationId) {
    const matched = memberships.find((m) => m.organizationId === activeOrganizationId);
    if (matched) {
      return matched;
    }
  }
  return memberships[0] ?? null;
}

function toTurkishErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
}

export interface CreateAuthStoreDependencies {
  readonly authGateway: AuthGateway;
  readonly localSessionRepo: LocalSessionRepository;
}

export function createAuthSessionStore(deps: CreateAuthStoreDependencies): AuthStore {
  return createStore<AuthStoreState>((set, get) => {
    const applyAuthenticatedSnapshot = (
      user: AuthenticatedUser,
      memberships: readonly OrganizationMembership[],
      preferredOrganizationId?: string | null,
    ): void => {
      const snapshot = deps.localSessionRepo.saveSessionSnapshot({
        user,
        memberships,
        preferredOrganizationId,
      });
      const active = resolveActiveMembership(
        snapshot.memberships,
        snapshot.activeOrganizationId,
      );

      if (!active) {
        set({
          stage: 'needs_organization',
          user,
          memberships: snapshot.memberships,
          activeOrganizationId: null,
          activeOrganization: null,
          activeRole: null,
          isSubmitting: false,
          errorMessage: null,
        });
        return;
      }

      set({
        stage: 'authenticated',
        user,
        memberships: snapshot.memberships,
        activeOrganizationId: active.organizationId,
        activeOrganization: active.organization,
        activeRole: active.role,
        isSubmitting: false,
        errorMessage: null,
      });
    };

    return {
      stage: 'hydrating',
      user: null,
      memberships: [],
      activeOrganizationId: null,
      activeOrganization: null,
      activeRole: null,
      isSubmitting: false,
      errorMessage: null,
      infoMessage: null,

      clearMessages() {
        set({ errorMessage: null, infoMessage: null });
      },

      async hydrate(): Promise<void> {
        set({ stage: 'hydrating', errorMessage: null });
        try {
          const currentUser = await deps.authGateway.getCurrentUser();
          if (!currentUser) {
            set({
              stage: 'unauthenticated',
              user: null,
              memberships: [],
              activeOrganizationId: null,
              activeOrganization: null,
              activeRole: null,
            });
            return;
          }

          // 1. Offline-first instant hydration from local SQLite snapshot
          const localSnapshot = deps.localSessionRepo.readSessionSnapshot(currentUser.id);
          if (localSnapshot && localSnapshot.memberships.length > 0) {
            const active = resolveActiveMembership(
              localSnapshot.memberships,
              localSnapshot.activeOrganizationId,
            );
            set({
              stage: active ? 'authenticated' : 'needs_organization',
              user: currentUser,
              memberships: localSnapshot.memberships,
              activeOrganizationId: active?.organizationId ?? null,
              activeOrganization: active?.organization ?? null,
              activeRole: active?.role ?? null,
            });
          }

          // 2. Refresh memberships from server if reachable; preserve offline access if unreachable
          try {
            const remoteMemberships = await deps.authGateway.listActiveMemberships();
            applyAuthenticatedSnapshot(
              currentUser,
              remoteMemberships,
              localSnapshot?.activeOrganizationId ?? null,
            );
          } catch {
            if (!localSnapshot || localSnapshot.memberships.length === 0) {
              set({
                stage: 'needs_organization',
                user: currentUser,
                memberships: [],
                activeOrganizationId: null,
                activeOrganization: null,
                activeRole: null,
              });
            }
          }
        } catch (error) {
          set({
            stage: 'unauthenticated',
            user: null,
            memberships: [],
            activeOrganizationId: null,
            activeOrganization: null,
            activeRole: null,
            errorMessage: toTurkishErrorMessage(error),
          });
        }
      },

      async signIn(credentials: SignInCredentials): Promise<boolean> {
        set({ isSubmitting: true, errorMessage: null, infoMessage: null });
        try {
          const previousUser = get().user;
          const user = await deps.authGateway.signIn(credentials);
          if (previousUser && previousUser.id !== user.id) {
            deps.localSessionRepo.purgeAllTenantData();
          }
          const memberships = await deps.authGateway.listActiveMemberships();
          applyAuthenticatedSnapshot(user, memberships);
          return true;
        } catch (error) {
          set({
            isSubmitting: false,
            errorMessage: toTurkishErrorMessage(error),
          });
          return false;
        }
      },

      async signInWithGoogle(): Promise<boolean> {
        set({ isSubmitting: true, errorMessage: null, infoMessage: null });
        try {
          const previousUser = get().user;
          const user = await deps.authGateway.signInWithGoogle();
          if (!user) {
            // User cancelled or dismissed browser sheet — return silently without error banner
            set({ isSubmitting: false, errorMessage: null });
            return false;
          }
          if (previousUser && previousUser.id !== user.id) {
            deps.localSessionRepo.purgeAllTenantData();
          }
          const memberships = await deps.authGateway.listActiveMemberships();
          applyAuthenticatedSnapshot(user, memberships);
          return true;
        } catch (error) {
          set({
            isSubmitting: false,
            errorMessage: toTurkishErrorMessage(error),
          });
          return false;
        }
      },

      async signUp(credentials: SignUpCredentials): Promise<SignUpOutcome | null> {
        set({ isSubmitting: true, errorMessage: null, infoMessage: null });
        try {
          const outcome = await deps.authGateway.signUp(credentials);
          if (outcome.kind === 'confirmation_required') {
            set({
              stage: 'unauthenticated',
              isSubmitting: false,
              infoMessage: `${outcome.email} adresine doğrulama bağlantısı gönderildi. E-postanızı onayladıktan sonra giriş yapabilirsiniz.`,
            });
            return outcome;
          }

          deps.localSessionRepo.purgeAllTenantData();
          const memberships = await deps.authGateway.listActiveMemberships();
          applyAuthenticatedSnapshot(outcome.user, memberships);
          return outcome;
        } catch (error) {
          set({
            isSubmitting: false,
            errorMessage: toTurkishErrorMessage(error),
          });
          return null;
        }
      },

      async createBusiness(input: CreateOrganizationInput): Promise<boolean> {
        const user = get().user;
        if (!user) {
          set({ errorMessage: 'Oturum bulunamadı. Lütfen yeniden giriş yapın.' });
          return false;
        }

        set({ isSubmitting: true, errorMessage: null, infoMessage: null });
        try {
          const createdMembership = await deps.authGateway.createOrganizationWithOwner(input);
          const existing = get().memberships.filter(
            (m) => m.organizationId !== createdMembership.organizationId,
          );
          const merged = [...existing, createdMembership];
          applyAuthenticatedSnapshot(user, merged, createdMembership.organizationId);
          return true;
        } catch (error) {
          set({
            isSubmitting: false,
            errorMessage: toTurkishErrorMessage(error),
          });
          return false;
        }
      },

      switchOrganization(organizationId: string): void {
        const user = get().user;
        if (!user) {
          return;
        }
        try {
          const snapshot = deps.localSessionRepo.setActiveOrganization(user.id, organizationId);
          const active = resolveActiveMembership(
            snapshot.memberships,
            snapshot.activeOrganizationId,
          );
          if (!active) {
            return;
          }
          set({
            stage: 'authenticated',
            activeOrganizationId: active.organizationId,
            activeOrganization: active.organization,
            activeRole: active.role,
            errorMessage: null,
          });
        } catch (error) {
          set({ errorMessage: toTurkishErrorMessage(error) });
        }
      },

      async signOut(): Promise<boolean> {
        set({ isSubmitting: true, errorMessage: null, infoMessage: null });
        try {
          const unsyncedCount = deps.localSessionRepo.countUnsyncedOutboxRows();
          if (unsyncedCount > 0) {
            set({
              isSubmitting: false,
              errorMessage: `Bu cihazda henüz sunucuya gönderilmemiş ${unsyncedCount} işlem var. Veri kaybını önlemek için senkronizasyon tamamlanmadan oturum kapatılamaz.`,
            });
            return false;
          }

          await deps.authGateway.signOut();
          deps.localSessionRepo.purgeAllTenantData();
          set({
            stage: 'unauthenticated',
            user: null,
            memberships: [],
            activeOrganizationId: null,
            activeOrganization: null,
            activeRole: null,
            isSubmitting: false,
            errorMessage: null,
          });
          return true;
        } catch (error) {
          set({
            isSubmitting: false,
            errorMessage: toTurkishErrorMessage(error),
          });
          return false;
        }
      },
    };
  });
}
