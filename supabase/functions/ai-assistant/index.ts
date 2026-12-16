import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { generateAssistantAnswer, resolveProviderConfig } from './providers.ts';
import { routeQuestionToTools } from './router.ts';
import { type AiAnalyticsToolName, type AiAssistantResponse } from './types.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_QUESTION_LENGTH = 500;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Yetkilendirme başlığı eksik.' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: 'Sunucu yapılandırması eksik.' }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse({ error: 'Geçersiz veya süresi dolmuş oturum.' }, 401);
  }

  let body: { organizationId?: unknown; question?: unknown };
  try {
    body = (await req.json()) as { organizationId?: unknown; question?: unknown };
  } catch {
    return jsonResponse({ error: 'Geçersiz JSON gövdesi.' }, 400);
  }

  const organizationId = typeof body.organizationId === 'string' ? body.organizationId.trim() : '';
  const question = typeof body.question === 'string' ? body.question.trim() : '';

  if (!organizationId) {
    return jsonResponse({ error: 'organizationId zorunludur.' }, 400);
  }
  if (!question || question.length > MAX_QUESTION_LENGTH) {
    return jsonResponse(
      { error: `Soru 1 ile ${MAX_QUESTION_LENGTH} karakter arasında olmalıdır.` },
      400,
    );
  }

  const invocations = routeQuestionToTools(question);
  const toolsUsedSet = new Set<AiAnalyticsToolName>();
  const dataSnapshot: Record<string, unknown> = {};

  for (const inv of invocations) {
    const rpcArgs = {
      p_organization_id: organizationId,
      ...inv.params,
    };

    const { data, error } = await supabase.rpc(inv.tool, rpcArgs);
    if (error) {
      const status = error.code === '42501' ? 403 : 400;
      return jsonResponse({ error: error.message }, status);
    }

    toolsUsedSet.add(inv.tool);
    if (inv.tool === 'ai_get_sales_and_profit_summary') {
      const periodKey = String(inv.params.p_period ?? 'daily');
      dataSnapshot[`${inv.tool}_${periodKey}`] = data;
    } else {
      dataSnapshot[inv.tool] = data;
    }
  }

  const toolsUsed = Array.from(toolsUsedSet);
  const config = resolveProviderConfig((key) => Deno.env.get(key));

  try {
    const result = await generateAssistantAnswer({
      config,
      question,
      toolsUsed,
      dataSnapshot,
    });

    const payload: AiAssistantResponse = {
      answer: result.answer,
      toolsUsed,
      dataSnapshot,
      provider: result.provider,
      isMock: result.isMock,
      mode: result.isMock ? 'mock_rpc' : 'live_ai',
    };
    return jsonResponse(payload, 200);
  } catch (err) {
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : 'Yapay zekâ servisi yanıt vermedi.',
      },
      502,
    );
  }
});
