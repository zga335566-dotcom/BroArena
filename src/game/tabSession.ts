const TAB_SESSION_KEY = 'broarena_tab_session';

export function getTabSessionToken(): string | null {
  const token = sessionStorage.getItem(TAB_SESSION_KEY);
  return token && token.length > 0 ? token : null;
}

export function setTabSessionToken(token: string | null): void {
  if (!token) {
    sessionStorage.removeItem(TAB_SESSION_KEY);
    return;
  }
  sessionStorage.setItem(TAB_SESSION_KEY, token);
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers = { ...extra };
  const token = getTabSessionToken();
  if (token) headers['X-Broarena-Session'] = token;
  return headers;
}
