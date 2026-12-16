'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { crossesSection, useInApp } from './AppLink';

/** Ctrl + Alt + A → админка. Компонент рендерится только для администрации. */
export function AdminHotkey() {
  const router = useRouter();
  const inApp = useInApp();
  const path = usePathname();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        if (inApp && crossesSection(path, '/admin')) window.location.assign('/admin');
        else router.push('/admin');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, inApp, path]);
  return null;
}
