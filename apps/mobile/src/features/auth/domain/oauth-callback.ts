export type OAuthCallbackResult =
  | { readonly kind: 'code'; readonly code: string }
  | { readonly kind: 'tokens'; readonly accessToken: string; readonly refreshToken: string }
  | { readonly kind: 'error'; readonly message: string };

function parseParamsString(raw: string): Map<string, string> {
  const map = new Map<string, string>();
  const cleaned = raw.replace(/^[?#]/, '');
  if (!cleaned) {
    return map;
  }
  for (const part of cleaned.split('&')) {
    if (!part) {
      continue;
    }
    const eqIndex = part.indexOf('=');
    if (eqIndex < 0) {
      map.set(decodeURIComponent(part), '');
    } else {
      const k = decodeURIComponent(part.slice(0, eqIndex));
      const v = decodeURIComponent(part.slice(eqIndex + 1).replace(/\+/g, ' '));
      map.set(k, v);
    }
  }
  return map;
}

export function parseOAuthCallbackUrl(callbackUrl: string): OAuthCallbackResult {
  const hashIdx = callbackUrl.indexOf('#');
  const queryIdx = callbackUrl.indexOf('?');

  const queryPart =
    queryIdx >= 0
      ? callbackUrl.slice(queryIdx, hashIdx >= 0 && hashIdx > queryIdx ? hashIdx : undefined)
      : '';
  const hashPart = hashIdx >= 0 ? callbackUrl.slice(hashIdx) : '';

  const queryParams = parseParamsString(queryPart);
  const hashParams = parseParamsString(hashPart);

  const errorCode = queryParams.get('error') ?? hashParams.get('error');
  const errorDesc =
    queryParams.get('error_description') ?? hashParams.get('error_description');
  if (errorCode || errorDesc) {
    return {
      kind: 'error',
      message: errorDesc || errorCode || 'Google ile giriş tamamlanamadı.',
    };
  }

  const code = queryParams.get('code') ?? hashParams.get('code');
  if (code) {
    return { kind: 'code', code };
  }

  const accessToken = hashParams.get('access_token') ?? queryParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token') ?? queryParams.get('refresh_token');
  if (accessToken && refreshToken) {
    return { kind: 'tokens', accessToken, refreshToken };
  }

  return {
    kind: 'error',
    message: 'Google dönüş bağlantısında oturum bilgisi bulunamadı.',
  };
}
