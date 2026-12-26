import { authHeaders, setTabSessionToken } from './tabSession';

export interface PlayerSession {
  login: string;
  nick: string | null;
}

export async function ensurePlayerSession(): Promise<PlayerSession> {
  const existing = await fetchSession();
  if (existing?.nick) {
    hideAuthOverlays();
    return existing;
  }
  if (!existing) await waitForLogin();
  else document.getElementById('auth')?.classList.add('hidden');
  const afterLogin = await fetchSession();
  if (!afterLogin) throw new Error('Не получилось войти.');
  if (afterLogin.nick) {
    hideAuthOverlays();
    return afterLogin;
  }
  await waitForNick(afterLogin.login);
  const ready = await fetchSession();
  if (!ready?.nick) throw new Error('Ник не сохранён.');
  hideAuthOverlays();
  return ready;
}

function hideAuthOverlays(): void {
  document.getElementById('auth')?.classList.add('hidden');
  document.getElementById('nick')?.classList.add('hidden');
}

async function fetchSession(): Promise<PlayerSession | null> {
  const response = await fetch('/api/auth/me', {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: authHeaders(),
  });
  if (response.status === 401) return null;
  const payload = await readAuthResponse(response);
  return parseSession(payload);
}

function waitForLogin(): Promise<void> {
  const overlay = document.getElementById('auth');
  const form = document.getElementById('auth-form') as HTMLFormElement | null;
  const loginInput = document.getElementById('auth-login') as HTMLInputElement | null;
  const passwordInput = document.getElementById('auth-password') as HTMLInputElement | null;
  const error = document.getElementById('auth-error');
  const register = document.getElementById('auth-register');
  if (!overlay || !form || !loginInput || !passwordInput || !error || !register) {
    return Promise.reject(new Error('Окно входа не собралось.'));
  }

  overlay.classList.remove('hidden');
  loginInput.focus();

  return new Promise((resolve, reject) => {
    const submit = async (mode: 'login' | 'register') => {
      setError(error, '');
      try {
        await postAuth(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
          login: loginInput.value,
          password: passwordInput.value,
        });
        overlay.classList.add('hidden');
        cleanup();
        resolve();
      } catch (err) {
        setError(error, err instanceof Error ? err.message : 'Не получилось войти.');
      }
    };

    const onSubmit = (event: Event) => {
      event.preventDefault();
      void submit('login');
    };
    const onRegister = () => {
      void submit('register');
    };
    const cleanup = () => {
      form.removeEventListener('submit', onSubmit);
      register.removeEventListener('click', onRegister);
    };

    form.addEventListener('submit', onSubmit);
    register.addEventListener('click', onRegister);
    overlay.addEventListener('auth-fail', () => reject(new Error('Окно входа закрылось.')), { once: true });
  });
}

function waitForNick(login: string): Promise<void> {
  const overlay = document.getElementById('nick');
  const form = document.getElementById('nick-form') as HTMLFormElement | null;
  const input = document.getElementById('nick-input') as HTMLInputElement | null;
  const error = document.getElementById('nick-error');
  if (!overlay || !form || !input || !error) {
    return Promise.reject(new Error('Окно ника не собралось.'));
  }

  overlay.classList.remove('hidden');
  input.focus();

  return new Promise((resolve) => {
    const onSubmit = async (event: Event) => {
      event.preventDefault();
      setError(error, '');
      const nick = input.value.trim();
      if (nick.toLowerCase() === login.toLowerCase()) {
        setError(error, 'Ник не может совпадать с логином.');
        return;
      }
      try {
        await postAuth('/api/auth/nick', { nick });
        overlay.classList.add('hidden');
        form.removeEventListener('submit', onSubmit);
        resolve();
      } catch (err) {
        setError(error, err instanceof Error ? err.message : 'Не получилось сохранить ник.');
      }
    };
    form.addEventListener('submit', onSubmit);
  });
}

async function postAuth(url: string, body: Record<string, string>): Promise<PlayerSession> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  return parseSession(await readAuthResponse(response));
}

async function readAuthResponse(response: Response): Promise<unknown> {
  const type = response.headers.get('content-type') ?? '';
  let payload: unknown = null;
  if (type.includes('application/json')) payload = await response.json();
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload
      ? String((payload as { error: unknown }).error)
      : 'Сервер отклонил вход.';
    throw new Error(message);
  }
  return payload;
}

function parseSession(payload: unknown): PlayerSession {
  if (!payload || typeof payload !== 'object') throw new Error('Сервер вернул пустой ответ.');
  const login = 'login' in payload ? String((payload as { login: unknown }).login) : '';
  const nickRaw = 'nick' in payload ? (payload as { nick: unknown }).nick : null;
  const nick = typeof nickRaw === 'string' && nickRaw ? nickRaw : null;
  const token = 'token' in payload ? String((payload as { token: unknown }).token) : '';
  if (!login) throw new Error('Сервер не вернул логин.');
  if (token) setTabSessionToken(token);
  return { login, nick };
}

export async function logoutPlayer(): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: '{}',
    });
  } catch {
    // The tab session is cleared even if the request fails.
  }
  setTabSessionToken(null);
}

function setError(node: HTMLElement, message: string): void {
  node.textContent = message;
  node.classList.toggle('hidden', !message);
}
