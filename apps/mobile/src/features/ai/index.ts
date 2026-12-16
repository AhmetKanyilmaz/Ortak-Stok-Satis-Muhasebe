export {
  AI_ANALYTICS_TOOLS,
  AI_TOOL_LABELS_TR,
  type AiAnalyticsToolName,
  type AiAssistantReply,
  aiAssistantResponseSchema,
  type AiChatMessage,
  aiQuestionInputSchema,
  MAX_AI_QUESTION_LENGTH,
  parseAiAssistantResponse,
  QUICK_QUESTIONS_TR,
} from './domain/entities';
export {
  buildLocalDeterministicReply,
  type LocalAiFallbackDeps,
} from './domain/local-fallback';
export type { AiAssistantGateway, AskAiAssistantInput } from './domain/ports';
export { type LocalAiFallbackHandler, SupabaseAiGateway } from './infrastructure/supabase-ai-gateway';
export { AiAssistantScreen } from './ui/ai-assistant-screen';
export { AiProvider, useAiGateway } from './ui/ai-provider';
