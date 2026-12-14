import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { authApi } from '@features/auth/api/authApi';
import { useSessionStore } from '@app/store/sessionStore';
import { renderView } from '../../test/render';
import SettingsView from './views/SettingsView/SettingsView';

vi.mock('@features/auth/api/authApi', () => ({
  authApi: { deleteAccount: vi.fn() },
}));

describe('Ajustes', () => {
  beforeEach(() => {
    vi.mocked(authApi.deleteAccount).mockReset();
    useSessionStore
      .getState()
      .setSession(
        { accessToken: 'a', refreshToken: 'r' },
        { id: '1', name: 'Ana', username: 'ana', email: 'ana@correo.com' },
      );
  });

  it('enlaza privacidad y términos', () => {
    renderView(<SettingsView />);
    expect(screen.getByRole('link', { name: /privacidad/i })).toHaveAttribute(
      'href',
      expect.stringContaining('/privacy'),
    );
    expect(screen.getByRole('link', { name: /términos/i })).toHaveAttribute(
      'href',
      expect.stringContaining('/terms'),
    );
  });

  it('borra la cuenta tras confirmar y cierra la sesión', async () => {
    vi.mocked(authApi.deleteAccount).mockResolvedValue();
    renderView(<SettingsView />);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar cuenta' }));
    expect(authApi.deleteAccount).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }));
    await waitFor(() => expect(authApi.deleteAccount).toHaveBeenCalledOnce());
    await waitFor(() => expect(useSessionStore.getState().user).toBeNull());
  });
});
