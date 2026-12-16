export type AiProviderKind =
  | 'gemini'
  | 'openai'
  | 'deepseek'
  | 'openrouter'
  | 'groq'
  | 'mock';

export type AiAnalyticsToolName =
  | 'ai_get_sales_and_profit_summary'
  | 'ai_get_top_selling_products'
  | 'ai_get_critical_stock_and_reorders'
  | 'ai_get_supplier_price_comparison';

export interface AiToolInvocation {
  readonly tool: AiAnalyticsToolName;
  readonly params: Record<string, unknown>;
}

export interface AiAssistantRequest {
  readonly organizationId: string;
  readonly question: string;
}

export interface AiAssistantResponse {
  readonly answer: string;
  readonly toolsUsed: readonly AiAnalyticsToolName[];
  readonly dataSnapshot: Record<string, unknown>;
  readonly provider: AiProviderKind;
  readonly isMock: boolean;
  readonly mode?: 'live_ai' | 'mock_rpc' | 'local_fallback';
}

export interface AiProviderConfig {
  readonly provider: AiProviderKind;
  readonly apiBaseUrl: string | null;
  readonly apiKey: string | null;
  readonly modelId: string | null;
  readonly timeoutMs: number;
}
