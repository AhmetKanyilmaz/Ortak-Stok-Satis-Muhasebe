import { createContext, type ReactNode, useContext } from 'react';

import {
  type CategoryRepository,
  type ProductRepository,
} from '@/features/catalog/domain/ports';

export interface CatalogRepositories {
  readonly categoryRepo: CategoryRepository;
  readonly productRepo: ProductRepository;
}

const CatalogRepositoriesContext = createContext<CatalogRepositories | null>(null);

export interface CatalogProviderProps {
  readonly repositories: CatalogRepositories;
  readonly children: ReactNode;
}

export function CatalogProvider({ repositories, children }: CatalogProviderProps) {
  return (
    <CatalogRepositoriesContext.Provider value={repositories}>
      {children}
    </CatalogRepositoriesContext.Provider>
  );
}

export function useCatalogRepositories(): CatalogRepositories {
  const ctx = useContext(CatalogRepositoriesContext);
  if (!ctx) {
    throw new Error('useCatalogRepositories must be used inside <CatalogProvider>.');
  }
  return ctx;
}
