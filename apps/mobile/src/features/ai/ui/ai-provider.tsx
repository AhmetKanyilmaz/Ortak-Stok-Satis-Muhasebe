import React, { createContext, useContext } from 'react';

import { type AiAssistantGateway } from '@/features/ai/domain/ports';

const AiGatewayContext = createContext<AiAssistantGateway | null>(null);

export interface AiProviderProps {
  readonly gateway: AiAssistantGateway;
  readonly children: React.ReactNode;
}

export function AiProvider({ gateway, children }: AiProviderProps) {
  return <AiGatewayContext.Provider value={gateway}>{children}</AiGatewayContext.Provider>;
}

export function useAiGateway(): AiAssistantGateway {
  const ctx = useContext(AiGatewayContext);
  if (!ctx) {
    throw new Error('useAiGateway must be used inside AiProvider.');
  }
  return ctx;
}
