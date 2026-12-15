import { createContext, type ReactNode, useContext } from 'react';

import { type InventoryRepository } from '@/features/inventory/domain/ports';

const InventoryRepositoryContext = createContext<InventoryRepository | null>(null);

export interface InventoryProviderProps {
  readonly repository: InventoryRepository;
  readonly children: ReactNode;
}

export function InventoryProvider({ repository, children }: InventoryProviderProps) {
  return (
    <InventoryRepositoryContext.Provider value={repository}>
      {children}
    </InventoryRepositoryContext.Provider>
  );
}

export function useInventoryRepository(): InventoryRepository {
  const ctx = useContext(InventoryRepositoryContext);
  if (!ctx) {
    throw new Error('useInventoryRepository must be used inside <InventoryProvider>.');
  }
  return ctx;
}
