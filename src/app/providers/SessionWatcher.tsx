import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@davidyero/ui-web/toast';
import { paths } from '@app/router/paths';
import { useSessionStore } from '@app/store/sessionStore';
import { setSessionExpiredHandler } from '@shared/services/http/httpClient';

/**
 * Sesión caducada sin remedio: se cierra, se avisa y se lleva al login. También sigue los
 * cambios de sesión de otras pestañas (tokens rotados, cierre de sesión, otra cuenta).
 */
export const SessionWatcher = (): null => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  useEffect(() => {
    setSessionExpiredHandler(() => {
      if (!useSessionStore.getState().tokens) return;
      useSessionStore.getState().clear('expired');
      queryClient.clear();
      toast.warning(t('sessionExpired'));
      navigate(paths.login, { replace: true });
    });
  }, [navigate, t, queryClient]);
  useEffect(() => {
    const onStorage = async (event: StorageEvent): Promise<void> => {
      if (event.key !== useSessionStore.persist.getOptions().name) return;
      const previousUserId = useSessionStore.getState().user?.id;
      await useSessionStore.persist.rehydrate();
      // Los datos en caché son de quien estaba antes.
      if (useSessionStore.getState().user?.id !== previousUserId) queryClient.clear();
    };
    const listener = (event: StorageEvent): void => void onStorage(event);
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, [queryClient]);
  return null;
};
