import type { TFunction } from 'i18next';

/** Lo que `useSettingsView` entrega a la vista. */
export interface SettingsViewModel {
  t: TFunction<'settings'>;
  email: string;
  /** Versión de `package.json`, inyectada en el build. */
  version: string;
  onSignOut: () => void;
  privacyUrl: string;
  termsUrl: string;
  deleteOpen: boolean;
  deleting: boolean;
  openDelete: () => void;
  closeDelete: () => void;
  onDeleteAccount: () => void;
}
