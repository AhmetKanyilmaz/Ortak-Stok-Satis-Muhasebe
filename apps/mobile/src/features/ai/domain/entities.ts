import { z } from 'zod';

export const AI_ANALYTICS_TOOLS = [
  'ai_get_sales_and_profit_summary',
  'ai_get_top_selling_products',
  'ai_get_critical_stock_and_reorders',
  'ai_get_supplier_price_comparison',
] as const;

export type AiAnalyticsToolName = (typeof AI_ANALYTICS_TOOLS)[number];

export const AI_TOOL_LABELS_TR: Record<AiAnalyticsToolName, string> = {
  ai_get_sales_and_profit_summary: 'Satış ve Kâr Özeti',
  ai_get_top_selling_products: 'En Çok Satan Ürünler',
  ai_get_critical_stock_and_reorders: 'Kritik Stok ve Sipariş Önerileri',
  ai_get_supplier_price_comparison: 'Tedarikçi Fiyat Karşılaştırması',
};

export const QUICK_QUESTIONS_TR: readonly string[] = [
  'Bugün ne kadar kazandım?',
  'Bu hafta hangi ürünler daha çok satıldı?',
  'Hangi ürünleri sipariş etmeliyim?',
  'Hangi tedarikçiden daha uygun fiyatla ürün alabilirim?',
  'Geçen aya göre satışlarım nasıl?',
];

export const MAX_AI_QUESTION_LENGTH = 500;

export const aiQuestionInputSchema = z.object({
  organizationId: z.string().uuid('Geçersiz işletme kimliği.'),
  question: z
    .string()
    .trim()
    .min(1, 'Lütfen bir soru yazın.')
    .max(MAX_AI_QUESTION_LENGTH, `Soru en fazla ${MAX_AI_QUESTION_LENGTH} karakter olabilir.`),
});

export const aiAssistantResponseSchema = z.object({
  answer: z.string().trim().min(1, 'Asistan yanıtı boş olamaz.'),
  toolsUsed: z.array(z.enum(AI_ANALYTICS_TOOLS)),
  dataSnapshot: z.record(z.string(), z.unknown()),
  provider: z.enum(['gemini', 'openai', 'deepseek', 'openrouter', 'groq', 'mock']),
  isMock: z.boolean(),
  mode: z.enum(['live_ai', 'mock_rpc', 'local_fallback']).optional(),
  isLocalFallback: z.boolean().optional(),
});

export type AiAssistantReply = z.infer<typeof aiAssistantResponseSchema>;

export function parseAiAssistantResponse(raw: unknown): AiAssistantReply {
  const parsed = aiAssistantResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('AI yanıt formatı doğrulanamadı.');
  }
  return parsed.data;
}

export interface AiChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly toolsUsed?: readonly AiAnalyticsToolName[];
  readonly provider?: AiAssistantReply['provider'];
  readonly isMock?: boolean;
  readonly isLocalFallback?: boolean;
  readonly createdAt: number;
}
