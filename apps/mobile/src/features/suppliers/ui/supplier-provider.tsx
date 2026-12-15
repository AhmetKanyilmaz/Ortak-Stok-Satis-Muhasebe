import { createContext, type ReactNode, useContext } from 'react';

import {
  type PurchaseOrderRepository,
  type SupplierRepository,
} from '@/features/suppliers/domain/ports';

export interface SupplierRepositories {
  readonly supplierRepo: SupplierRepository;
  readonly purchaseOrderRepo: PurchaseOrderRepository;
}

const SupplierRepositoriesContext = createContext<SupplierRepositories | null>(null);

export interface SupplierProviderProps {
  readonly repositories: SupplierRepositories;
  readonly children: ReactNode;
}

export function SupplierProvider({ repositories, children }: SupplierProviderProps) {
  return (
    <SupplierRepositoriesContext.Provider value={repositories}>
      {children}
    </SupplierRepositoriesContext.Provider>
  );
}

export function useSupplierRepositories(): SupplierRepositories {
  const ctx = useContext(SupplierRepositoriesContext);
  if (!ctx) {
    throw new Error('useSupplierRepositories must be used inside <SupplierProvider>.');
  }
  return ctx;
}
