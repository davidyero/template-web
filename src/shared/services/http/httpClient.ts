import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { loaderStore } from '@davidyero/ui-web/loader';
import { env } from '@app/config/env';
import { useSessionStore } from '@app/store/sessionStore';
import { AppError } from '@shared/services/errors/AppError';
import { normalizeError } from '@shared/services/errors/normalizeError';
import { tokensSchema, type Tokens } from '@shared/services/session/sessionSchemas';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** No levanta el loader global (polling, refetch en segundo plano, autosave). */
    silent?: boolean;
    /** No intenta refrescar el token (la propia llamada de refresh). */
    skipAuthRefresh?: boolean;
    _retried?: boolean;
    /** Cierre del loader de esta petición (idempotente). */
    _release?: () => void;
  }
}

export const http = axios.create({ baseURL: env.apiBaseUrl, timeout: 20_000 });

/** Se dispara cuando la sesión caducó sin remedio (logout + login + aviso). */
let onSessionExpired: () => void = () => undefined;
export const setSessionExpiredHandler = (handler: () => void): void => {
  onSessionExpired = handler;
};

const release = (config?: InternalAxiosRequestConfig): void => {
  config?._release?.();
  if (config) config._release = undefined;
};

http.interceptors.request.use((config) => {
  const token = useSessionStore.getState().tokens?.accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Loader de pantalla completa en toda petición que no sea silenciosa.
  if (!config.silent && !config._release) config._release = loaderStore.start();
  return config;
});

interface RefreshResult {
  tokens: Tokens;
  /** false = otra petición u otra pestaña ya había renovado: solo se adoptan sus tokens. */
  rotated: boolean;
}

// El refresh token es rotativo y se comparte entre pestañas: solo una puede gastarlo a la vez.
// Sin Web Locks (navegador antiguo o http sin TLS) se renueva igual, sin ese turno.
const withRefreshLock = async <T>(run: () => Promise<T>): Promise<T> => {
  const locks = (navigator as Partial<Navigator>).locks;
  return locks ? await locks.request(`${env.appSlug}:auth-refresh`, run) : run();
};

/** Relee la sesión guardada: ¿se cerró o la cambió otra mientras el refresh estaba en vuelo? */
const isSessionReplaced = async (refreshToken: string): Promise<boolean> => {
  await useSessionStore.persist.rehydrate();
  return useSessionStore.getState().tokens?.refreshToken !== refreshToken;
};

/** null = la sesión que pidió el refresh ya no es la actual: no se toca ni se reintenta. */
const refreshTokens = (staleAuthorization: unknown): Promise<RefreshResult | null> =>
  withRefreshLock(async () => {
    // Otra pestaña pudo rotar los tokens mientras esta tenía los antiguos en memoria.
    await useSessionStore.persist.rehydrate();
    const stored = useSessionStore.getState().tokens;
    if (!stored?.refreshToken) throw new AppError('UNAUTHORIZED', 401);
    if (staleAuthorization !== `Bearer ${stored.accessToken}`)
      return { tokens: stored, rotated: false };

    let data: unknown;
    try {
      ({ data } = await http.post<unknown>(
        '/auth/refresh',
        { refreshToken: stored.refreshToken },
        { silent: true, skipAuthRefresh: true },
      ));
    } catch (cause) {
      // El rechazo es del token antiguo: no debe cerrar la sesión que haya ahora.
      if (await isSessionReplaced(stored.refreshToken)) return null;
      throw cause;
    }
    const tokens = tokensSchema.parse((data as { tokens: unknown }).tokens);
    if (await isSessionReplaced(stored.refreshToken)) return null;
    useSessionStore.getState().setTokens(tokens);
    return { tokens, rotated: true };
  });

// Refresh ÚNICO: si varias peticiones caducan a la vez, todas esperan al mismo.
let refreshing: Promise<RefreshResult | null> | null = null;

/** El servidor rechazó el refresh token (o no hay): la sesión no tiene remedio. */
const isRefreshRejected = (error: AppError): boolean =>
  error.status === 401 || error.status === 403;

http.interceptors.response.use(
  (response) => {
    release(response.config);
    return response;
  },
  async (error: AxiosError) => {
    const config = error.config;
    release(config);
    const appError = normalizeError(error);

    if (
      config &&
      !config.skipAuthRefresh &&
      !config._retried &&
      appError.code === 'TOKEN_EXPIRED'
    ) {
      try {
        refreshing ??= refreshTokens(config.headers.Authorization).finally(() => {
          refreshing = null;
        });
        const result = await refreshing;
        if (!result) return Promise.reject(new AppError('UNAUTHORIZED', 401));
        const { tokens, rotated } = result;
        // Unos tokens adoptados pueden estar caducados también: aún les queda su refresh.
        config._retried = rotated;
        config.headers.Authorization = `Bearer ${tokens.accessToken}`;
        return http(config);
      } catch (cause) {
        const refreshError = normalizeError(cause);
        // Sin red, timeout o 5xx: el refresh token sigue valiendo, así que la sesión se conserva.
        if (!isRefreshRejected(refreshError)) return Promise.reject(refreshError);
        onSessionExpired();
        return Promise.reject(appError);
      }
    }

    if (
      (appError.code === 'UNAUTHORIZED' || appError.code === 'TOKEN_EXPIRED') &&
      !config?.skipAuthRefresh
    ) {
      onSessionExpired();
    }
    return Promise.reject(appError);
  },
);
