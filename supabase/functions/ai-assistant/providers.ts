import { buildDeterministicMockAnswer } from './router.ts';
import {
  type AiAnalyticsToolName,
  type AiProviderConfig,
  type AiProviderKind,
} from './types.ts';

const SYSTEM_PROMPT = `Sen Türkiye'deki küçük ve orta ölçekli perakende işletmeleri için çalışan bir Yapay Zekâ İş Asistanısın.
Kurallar:
1. Yalnızca sana JSON olarak verilen doğrulanmış işletme metriklerini kullan.
2. Asla kendi başına sayı uydurma, tahmin yürütme veya ham aritmetik yapma.
3. Para değerleri "*_minor" alanlarında kuruş cinsindendir (100 kuruş = 1,00 TL). Miktar değerleri "*_milli" alanlarında binde bir ölçeklidir (1000 milli = 1 adet/kg/lt).
4. Kısa, net, profesyonel ve anlaşılır Türkçe yanıt ver.
5. Veride olmayan bir bilgi sorulursa bunu açıkça belirt.`;

function normalizeProviderKind(raw: string | undefined): AiProviderKind {
  const lower = (raw ?? 'mock').trim().toLowerCase();
  if (
    lower === 'gemini' ||
    lower === 'openai' ||
    lower === 'deepseek' ||
    lower === 'openrouter' ||
    lower === 'groq' ||
    lower === 'mock'
  ) {
    return lower;
  }
  return 'mock';
}

export function resolveProviderConfig(envGet: (key: string) => string | undefined): AiProviderConfig {
  const provider = normalizeProviderKind(envGet('AI_PROVIDER'));
  const apiBaseUrl = envGet('AI_API_BASE_URL')?.trim() || null;
  const apiKey = envGet('AI_API_KEY')?.trim() || null;
  const modelId = envGet('AI_MODEL_ID')?.trim() || null;
  const timeoutRaw = Number(envGet('AI_TIMEOUT_MS') ?? '15000');
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 1000 ? Math.min(timeoutRaw, 30000) : 15000;

  return {
    provider,
    apiBaseUrl,
    apiKey,
    modelId,
    timeoutMs,
  };
}

function defaultOpenAiBaseUrl(provider: AiProviderKind): string {
  switch (provider) {
    case 'deepseek':
      return 'https://api.deepseek.com/v1';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1';
    case 'groq':
      return 'https://api.groq.com/openai/v1';
    case 'openai':
    default:
      return 'https://api.openai.com/v1';
  }
}

export async function generateAssistantAnswer(params: {
  config: AiProviderConfig;
  question: string;
  toolsUsed: readonly AiAnalyticsToolName[];
  dataSnapshot: Record<string, unknown>;
}): Promise<{ answer: string; provider: AiProviderKind; isMock: boolean }> {
  const { config, question, toolsUsed, dataSnapshot } = params;

  if (config.provider === 'mock' || !config.apiKey) {
    return {
      answer: buildDeterministicMockAnswer(toolsUsed, dataSnapshot),
      provider: 'mock',
      isMock: true,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  const userPrompt = JSON.stringify({
    soru: question,
    dogrulanmis_veriler: dataSnapshot,
  });

  try {
    if (config.provider === 'gemini') {
      const model = config.modelId ?? 'gemini-2.5-flash';
      const base = config.apiBaseUrl ?? 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${base.replace(/\/$/, '')}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 600 },
        }),
      });
      if (!res.ok) {
        throw new Error(`AI provider returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) {
        throw new Error('AI provider returned empty text.');
      }
      return { answer: text, provider: 'gemini', isMock: false };
    }

    const base = (config.apiBaseUrl ?? defaultOpenAiBaseUrl(config.provider)).replace(/\/$/, '');
    const model = config.modelId ?? 'gpt-4o-mini';
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 600,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`AI provider returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = json.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('AI provider returned empty text.');
    }
    return { answer: text, provider: config.provider, isMock: false };
  } finally {
    clearTimeout(timer);
  }
}
