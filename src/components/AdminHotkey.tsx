'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Ctrl + Alt + A → админка. Компонент рендерится только для роли Admin. */
export function AdminHotkey() {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        router.push('/admin');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);
  return null;
}
