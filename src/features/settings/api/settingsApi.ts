import { http } from '@shared/services/http/httpClient';

export const settingsApi = {
  // Borra la cuenta del usuario con sesión (el servidor la identifica por el token).
  deleteAccount: async (): Promise<void> => {
    await http.delete('/auth/account');
  },
};
