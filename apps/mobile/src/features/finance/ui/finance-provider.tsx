import React, { createContext, useContext } from 'react';

import { type CustomerRepository, type FinanceRepository } from '@/features/finance/domain/ports';

interface FinanceContextValue {
  readonly customerRepository: CustomerRepository;
  readonly financeRepository: FinanceRepository;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export interface FinanceProviderProps {
  readonly customerRepository: CustomerRepository;
  readonly financeRepository: FinanceRepository;
  readonly children: React.ReactNode;
}

export function FinanceProvider({
  customerRepository,
  financeRepository,
  children,
}: FinanceProviderProps) {
  return (
    <FinanceContext.Provider value={{ customerRepository, financeRepository }}>
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinanceRepositories(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinanceRepositories must be used inside FinanceProvider.');
  }
  return ctx;
}
