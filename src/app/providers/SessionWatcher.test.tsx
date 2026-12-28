import { render, waitFor } from '@testing-library/react';
import { useSessionStore } from '@app/store/sessionStore';
import { Providers } from '../../test/Providers';
import { SessionWatcher } from './SessionWatcher';

const user = { id: '1', name: 'Ana', username: 'ana', email: 'ana@correo.com' };

describe('SessionWatcher', () => {
  afterEach(() => useSessionStore.getState().clear());

  it('adopta los tokens que rota otra pestaña', async () => {
    const tokens = { accessToken: 'nuevo', refreshToken: 'r2' };
    const key = useSessionStore.persist.getOptions().name ?? '';
    useSessionStore.getState().setSession({ accessToken: 'viejo', refreshToken: 'r1' }, user);
    render(
      <Providers>
        <SessionWatcher />
      </Providers>,
    );
    localStorage.setItem(
      key,
      JSON.stringify({ state: { tokens, user, endedBy: null }, version: 1 }),
    );
    window.dispatchEvent(new StorageEvent('storage', { key }));
    await waitFor(() => expect(useSessionStore.getState().tokens).toEqual(tokens));
  });
});
