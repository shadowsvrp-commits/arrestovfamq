import { useCallback, useEffect, useState } from 'react';
import { get, loadSession, post, saveSession, setLogoutHandler } from './lib/api';
import { getPrefs } from './lib/prefs';
import { Session, type Route } from './lib/session';
import type { Me } from './lib/types';
import { Auth } from './screens/Auth';
import { Shell } from './screens/Shell';
import { Toasts } from './ui/kit';
import { Splash } from './ui/Splash';
import { TitleBar } from './ui/TitleBar';

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [splash, setSplash] = useState(getPrefs().splash);
  const [route, setRoute] = useState<Route>({ name: 'home' });

  useEffect(() => {
    setLogoutHandler(() => setMe(null));
    (async () => {
      if (await loadSession()) {
        try {
          setMe(await get<Me>('/me'));
        } catch {
          // сеанс истёк или сервер недоступен — покажем вход
        }
      }
      setReady(true);
    })();
  }, []);

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => {});
    await saveSession(null);
    setMe(null);
    setRoute({ name: 'home' });
  }, []);

  const go = useCallback((r: Route) => {
    setRoute(r);
    document.getElementById('page')?.scrollTo({ top: 0 });
  }, []);

  return (
    <>
      {ready &&
        (me ? (
          <Session.Provider value={{ me, setMe, logout, route, go }}>
            <Shell />
          </Session.Provider>
        ) : (
          <div className="auth-wrap">
            <TitleBar />
            <Auth
              onDone={(m) => {
                setMe(m);
                setRoute({ name: 'home' });
              }}
            />
          </div>
        ))}
      {splash && <Splash done={ready} onGone={() => setSplash(false)} />}
      <Toasts />
    </>
  );
}
