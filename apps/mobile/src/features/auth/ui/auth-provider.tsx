import { createContext, type ReactNode, useContext } from 'react';
import { useStore } from 'zustand';

import { type AuthStore, type AuthStoreState } from '@/features/auth/domain/auth-store';

const AuthStoreContext = createContext<AuthStore | null>(null);

export interface AuthSessionProviderProps {
  readonly store: AuthStore;
  readonly children: ReactNode;
}

export function AuthSessionProvider({ store, children }: AuthSessionProviderProps) {
  return <AuthStoreContext.Provider value={store}>{children}</AuthStoreContext.Provider>;
}

export function useAuthSession<TSelected>(
  selector: (state: AuthStoreState) => TSelected,
): TSelected {
  const store = useContext(AuthStoreContext);
  if (!store) {
    throw new Error('useAuthSession must be used inside <AuthSessionProvider>.');
  }
  return useStore(store, selector);
}
