import { type SupabaseClient } from '@supabase/supabase-js';

import {
  aiQuestionInputSchema,
  type AiAssistantReply,
  parseAiAssistantResponse,
} from '@/features/ai/domain/entities';
import { type AiAssistantGateway, type AskAiAssistantInput } from '@/features/ai/domain/ports';

export type LocalAiFallbackHandler = (input: AskAiAssistantInput) => AiAssistantReply;

async function extractEdgeFunctionErrorInfo(error: unknown): Promise<{
  status: number | null;
  serverMessage: string | null;
}> {
  if (!error || typeof error !== 'object') {
    return { status: null, serverMessage: null };
  }

  const errObj = error as {
    name?: string;
    message?: string;
    context?: { status?: number; json?: () => Promise<unknown>; text?: () => Promise<string> };
  };

  const status = typeof errObj.context?.status === 'number' ? errObj.context.status : null;
  let serverMessage: string | null = null;

  try {
    if (errObj.context && typeof errObj.context.json === 'function') {
      const parsed = (await errObj.context.json()) as { error?: unknown; message?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        serverMessage = parsed.error.trim();
      } else if (typeof parsed?.message === 'string' && parsed.message.trim()) {
        serverMessage = parsed.message.trim();
      }
    }
  } catch {
    // Ignore non-JSON error context
  }

  return { status, serverMessage };
}

export class SupabaseAiGateway implements AiAssistantGateway {
  private readonly supabase: SupabaseClient;
  private readonly localFallback?: LocalAiFallbackHandler;

  constructor(supabase: SupabaseClient, localFallback?: LocalAiFallbackHandler) {
    this.supabase = supabase;
    this.localFallback = localFallback;
  }

  async askQuestion(input: AskAiAssistantInput): Promise<AiAssistantReply> {
    const validatedInput = aiQuestionInputSchema.safeParse(input);
    if (!validatedInput.success) {
      const firstIssue = validatedInput.error.issues[0]?.message ?? 'Geçersiz soru.';
      throw new Error(firstIssue);
    }

    const tryFallback = (): AiAssistantReply | null => {
      if (!this.localFallback) {
        return null;
      }
      return this.localFallback(validatedInput.data);
    };

    try {
      const { data: sessionData } = await this.supabase.auth.getSession();
      if (!sessionData.session?.access_token) {
        const fallback = tryFallback();
        if (fallback) {
          return fallback;
        }
        throw new Error('Ortak Asistan için aktif internet ve oturum bağlantısı gerekir.');
      }

      const { data, error } = await this.supabase.functions.invoke('ai-assistant', {
        body: validatedInput.data,
      });

      if (error) {
        const { status, serverMessage } = await extractEdgeFunctionErrorInfo(error);
        if (status === 401 || status === 403) {
          throw new Error(
            serverMessage ?? 'Bu işletme verilerine erişim yetkiniz doğrulanamadı.',
          );
        }

        const fallback = tryFallback();
        if (fallback) {
          return fallback;
        }

        throw new Error(
          serverMessage ?? 'Ortak Asistan sunucusuna şu anda ulaşılamıyor. Lütfen tekrar deneyin.',
        );
      }

      return parseAiAssistantResponse(data);
    } catch (err) {
      const fallback = tryFallback();
      if (
        fallback &&
        !(
          err instanceof Error &&
          err.message.includes('yetkiniz doğrulanamadı')
        )
      ) {
        return fallback;
      }

      if (err instanceof Error && err.message) {
        const lower = err.message.toLowerCase();
        if (
          lower.includes('non-2xx') ||
          lower.includes('network') ||
          lower.includes('fetch') ||
          lower.includes('relay')
        ) {
          throw new Error(
            'Ortak Asistan sunucusuna ulaşılamadı. İnternet bağlantınızı kontrol edin.',
          );
        }
        throw err;
      }
      throw new Error('Ortak Asistandan yanıt alınırken beklenmeyen bir hata oluştu.');
    }
  }
}
