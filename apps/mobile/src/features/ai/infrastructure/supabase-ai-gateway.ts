import { type SupabaseClient } from '@supabase/supabase-js';

import {
  aiQuestionInputSchema,
  type AiAssistantReply,
  parseAiAssistantResponse,
} from '@/features/ai/domain/entities';
import { type AiAssistantGateway, type AskAiAssistantInput } from '@/features/ai/domain/ports';

export class SupabaseAiGateway implements AiAssistantGateway {
  private readonly supabase: SupabaseClient;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  async askQuestion(input: AskAiAssistantInput): Promise<AiAssistantReply> {
    const validatedInput = aiQuestionInputSchema.safeParse(input);
    if (!validatedInput.success) {
      const firstIssue = validatedInput.error.issues[0]?.message ?? 'Geçersiz soru.';
      throw new Error(firstIssue);
    }

    const { data: sessionData } = await this.supabase.auth.getSession();
    if (!sessionData.session?.access_token) {
      throw new Error('AI Asistanı için aktif internet ve oturum bağlantısı gerekir.');
    }

    try {
      const { data, error } = await this.supabase.functions.invoke('ai-assistant', {
        body: validatedInput.data,
      });

      if (error) {
        throw new Error(error.message || 'AI Asistanına ulaşılamadı.');
      }

      return parseAiAssistantResponse(data);
    } catch (err) {
      if (err instanceof Error && err.message) {
        if (err.message.toLowerCase().includes('network') || err.message.toLowerCase().includes('fetch')) {
          throw new Error('İnternet bağlantısı kurulamadı. AI Asistanı çevrimiçi çalışır.');
        }
        throw err;
      }
      throw new Error('AI Asistanından yanıt alınırken beklenmeyen bir hata oluştu.');
    }
  }
}
