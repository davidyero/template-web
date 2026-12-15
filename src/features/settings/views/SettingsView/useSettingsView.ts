import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@davidyero/ui-web/toast';
import { env } from '@app/config/env';
import { useSessionStore } from '@app/store/sessionStore';
import { useErrorMessage } from '@shared/hooks/useErrorMessage';
import { signOut } from '@shared/services/session/signOut';
import { settingsApi } from '../../api/settingsApi';
import type { SettingsViewModel } from './SettingsView.types';

export const useSettingsView = (): SettingsViewModel => {
  const { t } = useTranslation('settings');
  const queryClient = useQueryClient();
  const describe = useErrorMessage();
  const email = useSessionStore((s) => s.user?.email ?? '');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deletion = useMutation({
    mutationFn: settingsApi.deleteAccount,
    onSuccess: () => {
      setDeleteOpen(false);
      signOut(queryClient);
    },
    onError: (error) => toast.error(describe(error).message),
  });
  return {
    t,
    email,
    // Versión leída de package.json en el build (__APP_VERSION__), nunca escrita a mano.
    version: env.appVersion,
    onSignOut: () => signOut(queryClient),
    privacyUrl: env.legal.privacy,
    termsUrl: env.legal.terms,
    deleteOpen,
    deleting: deletion.isPending,
    openDelete: () => setDeleteOpen(true),
    closeDelete: () => setDeleteOpen(false),
    onDeleteAccount: () => deletion.mutate(),
  };
};
