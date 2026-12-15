import { type SupabaseClient } from '@supabase/supabase-js';

import {
  aiQuestionInputSchema,
  MAX_AI_QUESTION_LENGTH,
  parseAiAssistantResponse,
} from '@/features/ai/domain/entities';
import { SupabaseAiGateway } from '@/features/ai/infrastructure/supabase-ai-gateway';

describe('FT-08 AI Gateway Validation & Mock-Honesty', () => {
  const validOrgId = '01950000-0000-7000-8000-000000000801';

  it('validates question input length and organizationId UUID', () => {
    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: 'not-a-uuid',
        question: 'Bugün ne kadar kazandım?',
      }).success,
    ).toBe(false);

    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: validOrgId,
        question: '   ',
      }).success,
    ).toBe(false);

    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: validOrgId,
        question: 'a'.repeat(MAX_AI_QUESTION_LENGTH + 1),
      }).success,
    ).toBe(false);

    expect(
      aiQuestionInputSchema.safeParse({
        organizationId: validOrgId,
        question: 'Bugün ne kadar kazandım?',
      }).success,
    ).toBe(true);
  });

  it('rejects malformed AI responses and preserves isMock honesty flag', () => {
    expect(() =>
      parseAiAssistantResponse({
        answer: '',
        toolsUsed: ['ai_get_sales_and_profit_summary'],
        dataSnapshot: {},
        provider: 'mock',
        isMock: true,
      }),
    ).toThrow('AI yanıt formatı doğrulanamadı.');

    expect(() =>
      parseAiAssistantResponse({
        answer: 'Merhaba',
        toolsUsed: ['unknown_tool'],
        dataSnapshot: {},
        provider: 'mock',
        isMock: true,
      }),
    ).toThrow('AI yanıt formatı doğrulanamadı.');

    const valid = parseAiAssistantResponse({
      answer: 'Bugün 1 satış gerçekleşti.',
      toolsUsed: ['ai_get_sales_and_profit_summary'],
      dataSnapshot: { ai_get_sales_and_profit_summary_daily: { sale_count: 1 } },
      provider: 'mock',
      isMock: true,
    });
    expect(valid.isMock).toBe(true);
    expect(valid.provider).toBe('mock');
  });

  it('requires active session and validates Edge Function responses via SupabaseAiGateway', async () => {
    const noSessionClient = {
      auth: {
        getSession: async () => ({ data: { session: null } }),
      },
    } as unknown as SupabaseClient;

    const gatewayNoSession = new SupabaseAiGateway(noSessionClient);
    await expect(
      gatewayNoSession.askQuestion({
        organizationId: validOrgId,
        question: 'Bugün ne kadar kazandım?',
      }),
    ).rejects.toThrow('aktif internet ve oturum');

    const validSessionClient = {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'test-jwt' } } }),
      },
      functions: {
        invoke: async () => ({
          data: {
            answer: 'Bugün toplam 3 satış ile 450,00 TL ciro elde edildi.',
            toolsUsed: ['ai_get_sales_and_profit_summary'],
            dataSnapshot: { ai_get_sales_and_profit_summary_daily: { sale_count: 3 } },
            provider: 'mock',
            isMock: true,
          },
          error: null,
        }),
      },
    } as unknown as SupabaseClient;

    const gateway = new SupabaseAiGateway(validSessionClient);
    const reply = await gateway.askQuestion({
      organizationId: validOrgId,
      question: 'Bugün ne kadar kazandım?',
    });
    expect(reply.isMock).toBe(true);
    expect(reply.toolsUsed).toEqual(['ai_get_sales_and_profit_summary']);
  });
});
