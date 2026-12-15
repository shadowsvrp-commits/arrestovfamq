'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { DiscordIcon } from '@/components/BrandIcons';

/** Ссылка-приглашение в Discord с кнопкой «скопировать». */
export function InviteChip({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  const short = url.replace(/^https?:\/\//, '').replace(/\/$/, '');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {}
  }

  return (
    <div className="invite">
      <DiscordIcon size={18} />
      <a href={url} target="_blank" rel="noopener noreferrer" className="invite__link">
        {short}
      </a>
      <button type="button" className="invite__copy" onClick={copy} aria-label={done ? 'Ссылка скопирована' : 'Скопировать ссылку'} title="Скопировать ссылку">
        {done ? <Check size={16} /> : <Copy size={16} />}
      </button>
    </div>
  );
}
