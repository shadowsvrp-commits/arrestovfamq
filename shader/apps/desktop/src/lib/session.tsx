import { createContext, useContext } from 'react';
import type { Me } from './types';

export type Route =
  | { name: 'home' }
  | { name: 'messages' }
  | { name: 'friends' }
  | { name: 'communities' }
  | { name: 'activity' }
  | { name: 'profile'; username?: string }
  | { name: 'settings'; tab?: SettingsTab };
export type SettingsTab = 'account' | 'security' | 'profile' | 'appearance' | 'privacy' | 'notifications' | 'about';

export type SessionCtx = {
  me: Me;
  setMe: (m: Me) => void;
  logout: () => Promise<void>;
  route: Route;
  go: (r: Route) => void;
};
export const Session = createContext<SessionCtx | null>(null);
export const useSession = () => useContext(Session)!;
