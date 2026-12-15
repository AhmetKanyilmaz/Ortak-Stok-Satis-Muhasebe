import { createContext, type ReactNode, useContext } from 'react';
import { useStore } from 'zustand';

import { type CartStore, type CartStoreState } from '@/features/pos/domain/cart-store';
import { type PosRepository } from '@/features/pos/domain/ports';

interface PosContextValue {
  readonly repository: PosRepository;
  readonly cartStore: CartStore;
}

const PosContext = createContext<PosContextValue | null>(null);

export interface PosProviderProps {
  readonly repository: PosRepository;
  readonly cartStore: CartStore;
  readonly children: ReactNode;
}

export function PosProvider({ repository, cartStore, children }: PosProviderProps) {
  return (
    <PosContext.Provider value={{ repository, cartStore }}>
      {children}
    </PosContext.Provider>
  );
}

export function usePosRepository(): PosRepository {
  const ctx = useContext(PosContext);
  if (!ctx) {
    throw new Error('usePosRepository must be used inside <PosProvider>.');
  }
  return ctx.repository;
}

export function useCart<TSelected>(selector: (state: CartStoreState) => TSelected): TSelected {
  const ctx = useContext(PosContext);
  if (!ctx) {
    throw new Error('useCart must be used inside <PosProvider>.');
  }
  return useStore(ctx.cartStore, selector);
}
