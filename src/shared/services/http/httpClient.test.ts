import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { loaderStore } from '@davidyero/ui-web/loader';
import { useSessionStore } from '@app/store/sessionStore';
import { http, setSessionExpiredHandler } from './httpClient';

/** Adaptador que deja la petición colgada hasta que el test la resuelva. */
const pendingAdapter = () => {
  let resolve: (() => void) | null = null;
  const adapter: AxiosAdapter = (config) =>
    new Promise((ok) => {
      resolve = () => ok({ data: {}, status: 200, statusText: 'OK', headers: {}, config });
    });
  return { adapter, started: () => resolve !== null, finish: () => resolve?.() };
};

describe('httpClient', () => {
  afterEach(() => loaderStore.reset());

  it('levanta el loader global durante la petición y lo baja al terminar', async () => {
    const { adapter, started, finish } = pendingAdapter();
    const request = http.get('/algo', { adapter });
    await vi.waitFor(() => expect(started()).toBe(true));
    expect(loaderStore.getActive()).toBe(1);
    finish();
    await request;
    expect(loaderStore.getActive()).toBe(0);
  });

  it('una petición silenciosa no levanta el loader', async () => {
    const { adapter, started, finish } = pendingAdapter();
    const request = http.get('/polling', { adapter, silent: true });
    await vi.waitFor(() => expect(started()).toBe(true));
    expect(loaderStore.getActive()).toBe(0);
    finish();
    await request;
  });

  it('lo baja también cuando la petición falla', async () => {
    const adapter: AxiosAdapter = (config) =>
      Promise.reject(new AxiosError('caída', 'ERR_NETWORK', config));
    await expect(http.get('/falla', { adapter })).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(loaderStore.getActive()).toBe(0);
  });
});

describe('refresh del token', () => {
  const user = { id: '1', name: 'Ana', username: 'ana', email: 'ana@correo.com' };
  const oldTokens = { accessToken: 'viejo', refreshToken: 'r1' };
  const newTokens = { accessToken: 'nuevo', refreshToken: 'r2' };
  const originalAdapter = http.defaults.adapter;
  const onExpired = vi.fn();
  const refresh = vi.fn<AxiosAdapter>();

  const reply = (
    config: InternalAxiosRequestConfig,
    status: number,
    data: unknown,
  ): Promise<AxiosResponse> => {
    const response = { data, status, statusText: '', headers: {}, config };
    return status < 400
      ? Promise.resolve(response)
      : Promise.reject(new AxiosError('fallo', undefined, config, null, response));
  };

  beforeEach(() => {
    onExpired.mockReset();
    refresh.mockReset();
    setSessionExpiredHandler(onExpired);
    useSessionStore.getState().setSession(oldTokens, user);
    // El servidor solo acepta el access token nuevo.
    http.defaults.adapter = (config) => {
      if (config.url === '/auth/refresh') return refresh(config);
      return config.headers.Authorization === 'Bearer nuevo'
        ? reply(config, 200, 'ok')
        : reply(config, 401, { error: { code: 'TOKEN_EXPIRED' } });
    };
  });

  afterEach(() => {
    http.defaults.adapter = originalAdapter;
    setSessionExpiredHandler(() => undefined);
    vi.unstubAllGlobals();
    useSessionStore.getState().clear();
    loaderStore.reset();
  });

  it('renueva una sola vez para varias peticiones y las reintenta', async () => {
    refresh.mockImplementation((config) => reply(config, 200, { tokens: newTokens }));
    const [a, b] = await Promise.all([http.get('/a'), http.get('/b')]);
    expect([a.data, b.data]).toEqual(['ok', 'ok']);
    expect(refresh).toHaveBeenCalledOnce();
    expect(useSessionStore.getState().tokens).toEqual(newTokens);
  });

  it('si el refresh falla por red, conserva la sesión y devuelve ese error', async () => {
    refresh.mockImplementation((config) =>
      Promise.reject(new AxiosError('caída', 'ERR_NETWORK', config)),
    );
    await expect(http.get('/a')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(onExpired).not.toHaveBeenCalled();
    expect(useSessionStore.getState().tokens).toEqual(oldTokens);
  });

  it('si el refresh da un 5xx, conserva la sesión', async () => {
    refresh.mockImplementation((config) => reply(config, 503, ''));
    await expect(http.get('/a')).rejects.toMatchObject({ status: 503 });
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('si el servidor rechaza el refresh, la sesión caduca', async () => {
    refresh.mockImplementation((config) => reply(config, 401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(http.get('/a')).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
    expect(onExpired).toHaveBeenCalled();
  });

  it('si otra pestaña ya rotó los tokens, los adopta sin gastar el refresh antiguo', async () => {
    const { name } = useSessionStore.persist.getOptions();
    localStorage.setItem(
      name ?? '',
      JSON.stringify({ state: { tokens: newTokens, user, endedBy: null }, version: 1 }),
    );
    expect(useSessionStore.getState().tokens).toEqual(oldTokens);
    expect((await http.get('/a')).data).toBe('ok');
    expect(refresh).not.toHaveBeenCalled();
    expect(useSessionStore.getState().tokens).toEqual(newTokens);
  });

  it('si se cierra sesión con el refresh en vuelo, no la revive', async () => {
    refresh.mockImplementation((config) => {
      useSessionStore.getState().clear('signedOut');
      return reply(config, 200, { tokens: newTokens });
    });
    await expect(http.get('/a')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(useSessionStore.getState()).toMatchObject({ tokens: null, endedBy: 'signedOut' });
    expect(refresh).toHaveBeenCalledOnce();
    expect(onExpired).not.toHaveBeenCalled();
  });

  it.each([
    ['acepta', 200, { tokens: newTokens }],
    ['rechaza', 401, { error: { code: 'UNAUTHORIZED' } }],
  ])(
    'si otra pestaña entra con otra cuenta y el servidor %s el refresh, conserva la cuenta nueva',
    async (_case, status, data) => {
      const otherUser = { ...user, id: '2' };
      const otherTokens = { accessToken: 'otra', refreshToken: 'o1' };
      refresh.mockImplementation((config) => {
        localStorage.setItem(
          useSessionStore.persist.getOptions().name ?? '',
          JSON.stringify({
            state: { tokens: otherTokens, user: otherUser, endedBy: null },
            version: 1,
          }),
        );
        return reply(config, status, data);
      });
      await expect(http.get('/a')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      expect(useSessionStore.getState()).toMatchObject({ tokens: otherTokens, user: otherUser });
      expect(onExpired).not.toHaveBeenCalled();
    },
  );

  it('renueva dentro de un lock compartido entre pestañas', async () => {
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => run());
    vi.stubGlobal('navigator', { locks: { request } });
    refresh.mockImplementation((config) => reply(config, 200, { tokens: newTokens }));
    await http.get('/a');
    expect(request).toHaveBeenCalledOnce();
  });
});
