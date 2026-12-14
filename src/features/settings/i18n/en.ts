import type { StringRecord } from '@shared/i18n/types';
import type { settingsEs } from './es';

export const settingsEn: StringRecord<typeof settingsEs> = {
  title: 'Settings',
  'section.preferences': 'Preferences',
  'section.account': 'Account',
  'account.signedInAs': 'Signed in as {{email}}',
  'legal.title': 'Legal',
  'legal.privacy': 'Privacy policy',
  'legal.terms': 'Terms and conditions',
  'delete.button': 'Delete account',
  'delete.title': 'Delete your account?',
  'delete.body': 'Your account and data will be permanently deleted. This cannot be undone.',
  'delete.confirm': 'Yes, delete',
  'delete.cancel': 'Cancel',
  signOut: 'Sign out',
  version: 'Version {{version}}',
  signature: 'by @Davidyero 🐘',
};
