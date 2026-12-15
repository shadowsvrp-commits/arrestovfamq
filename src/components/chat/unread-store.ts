'use client';

import { useSyncExternalStore } from 'react';

/** Непрочитанные в чате: один опрос на всю страницу, сколько бы значков ни было. */
export type Unread = { n: number; ping: boolean };

const ZERO: Unread = { n: 0, ping: false };
let state: Unread = ZERO;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let inflight = false;
let off = false;

function emit(next: Unread) {
  if (next.n === state.n && next.ping === state.ping) return;
  state = next;
  for (const l of listeners) l();
}

export async function refreshUnread() {
  if (off || inflight || document.visibilityState !== 'visible') return;
  inflight = true;
  try {
    const res = await fetch('/api/chat/unread', { cache: 'no-store' });
    if (res.status === 401) {
      off = true;
      emit(ZERO);
      return;
    }
    if (res.ok) emit((await res.json()) as Unread);
  } catch {
    // сеть моргнула — попробуем в следующий раз
  } finally {
    inflight = false;
  }
}

/** Чат открыт и прочитан — значок гасим сразу, не дожидаясь опроса. */
export function clearUnread() {
  emit(ZERO);
}

const onWake = () => void refreshUnread();

function subscribe(l: () => void) {
  listeners.add(l);
  if (listeners.size === 1) {
    off = false;
    void refreshUnread();
    timer = setInterval(onWake, 60_000);
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
  }
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) {
      clearInterval(timer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    }
  };
}

export function useUnread(): Unread {
  return useSyncExternalStore(subscribe, () => state, () => ZERO);
}
