'use client';

import { Check, Download, Share, ShieldCheck, Smartphone, SquarePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type OS = 'ios' | 'android' | null;
type Bip = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
declare global {
  interface Window {
    __shBip?: Bip | null;
  }
}

/**
 * Кнопки на главной сайта. Компьютер — «Скачать для Windows» и QR-код для телефона.
 * Android — файл приложения SHADER.apk; запасной путь — значок на экран «Домой» (системная установка или подсказка).
 * iPhone и iPad — три шага в Safari: «Поделиться» → «На экран „Домой“» → «Добавить».
 */
export function LandingCta({ os: serverOS, winUrl, apkUrl, qr, host }: { os: OS; winUrl: string; apkUrl: string; qr: boolean[][]; host: string }) {
  const [os, setOS] = useState<OS>(serverOS);
  const [bip, setBip] = useState<Bip | null>(null);
  const [sheet, setSheet] = useState<'ios' | 'android' | 'apk' | 'qr' | null>(null);
  const [done, setDone] = useState(false);
  const [ipad, setIpad] = useState(false);
  const dlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // Сюда пришли уже внутри приложения (переходом по ссылке) — в приложение.
    if (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) {
      location.replace('/m');
      return;
    }
    // iPad в Safari представляется компьютером Mac — узнаём его по сенсорному экрану.
    const macTouch = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    if (!serverOS && macTouch) setOS('ios');
    setIpad(macTouch || /iPad/.test(navigator.userAgent));
    setBip(window.__shBip ?? null);
    const onBip = () => setBip(window.__shBip ?? null);
    const onInstalled = () => { setDone(true); setBip(null); };
    window.addEventListener('sh-bip', onBip);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('sh-bip', onBip);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [serverOS]);

  useEffect(() => {
    if (os && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, [os]);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (sheet && !d.open) d.showModal();
    if (!sheet && d.open) d.close();
  }, [sheet]);

  async function installAndroid() {
    if (!bip) return setSheet('android');
    await bip.prompt();
    const { outcome } = await bip.userChoice;
    window.__shBip = null;
    setBip(null);
    if (outcome === 'accepted') setDone(true);
  }

  const winBtn = winUrl ? (
    <a className="land__btn" href={winUrl} rel="noopener noreferrer">
      <Download size={20} aria-hidden="true" /> Скачать для Windows
    </a>
  ) : (
    <span className="land__btn land__btn--off" aria-disabled="true">Скоро</span>
  );

  return (
    <div className="land__cta">
      {os === 'android' && (
        <>
          <a className="land__btn" href={apkUrl} rel="noopener noreferrer" onClick={() => setSheet('apk')}>
            <Download size={20} aria-hidden="true" /> Скачать для Android
          </a>
          {done ? (
            <p className="land__done" role="status"><Check size={20} aria-hidden="true" /> SHADER на экране «Домой» — откройте его оттуда</p>
          ) : (
            <button type="button" className="land__alt" onClick={installAndroid}>
              или значок на экран «Домой» без установки
            </button>
          )}
        </>
      )}
      {os === 'ios' && (
        <button type="button" className="land__btn" onClick={() => setSheet('ios')}>
          <Smartphone size={20} aria-hidden="true" /> Установить на {ipad ? 'iPad' : 'iPhone'}
        </button>
      )}
      {!os && (
        <div className="land__btns">
          {winBtn}
          <button type="button" className="land__btn land__btn--ghost" onClick={() => setSheet('qr')}>
            <Smartphone size={20} aria-hidden="true" /> На телефон
          </button>
        </div>
      )}
      <p className="land__note">
        {os === 'android'
          ? 'Файл SHADER.apk · Android 7 и новее · бесплатно'
          : os
            ? 'Бесплатно · без магазина приложений · значок на экране «Домой»'
            : 'Windows 10 и 11 · Android и iPhone · бесплатно'}
      </p>

      <dialog
        ref={dlg}
        className="land__sheet"
        aria-labelledby="land-sheet-title"
        onClose={() => setSheet(null)}
        onClick={(e) => { if (e.target === e.currentTarget) setSheet(null); }}
      >
        <div className="land__sheet-in">
          <button type="button" className="land__x" onClick={() => setSheet(null)} aria-label="Закрыть">
            <X size={20} aria-hidden="true" />
          </button>
          {sheet === 'ios' && (
            <>
              <h2 id="land-sheet-title">SHADER на экран «Домой»</h2>
              <ol className="land__steps">
                <li><span className="land__ico"><Share size={18} aria-hidden="true" /></span> Нажмите «Поделиться» внизу Safari (на iPad — вверху)</li>
                <li><span className="land__ico"><SquarePlus size={18} aria-hidden="true" /></span> Выберите «На экран „Домой“» — если не видно, пролистайте список</li>
                <li><span className="land__ico"><Check size={18} aria-hidden="true" /></span> Нажмите «Добавить» и откройте SHADER со значка</li>
              </ol>
              <p className="land__hint">Нет такого пункта? Откройте {host} в Safari.</p>
            </>
          )}
          {sheet === 'android' && (
            <>
              <h2 id="land-sheet-title">SHADER на экран «Домой»</h2>
              <ol className="land__steps">
                <li><span className="land__ico">⋮</span> Откройте меню браузера — три точки справа вверху</li>
                <li><span className="land__ico"><SquarePlus size={18} aria-hidden="true" /></span> Выберите «Установить приложение» или «Добавить на главный экран»</li>
                <li><span className="land__ico"><Check size={18} aria-hidden="true" /></span> Подтвердите и откройте SHADER со значка</li>
              </ol>
              <p className="land__hint">Пункта нет — значит, SHADER уже установлен или браузер этого не умеет: откройте {host} в Chrome.</p>
            </>
          )}
          {sheet === 'apk' && (
            <>
              <h2 id="land-sheet-title">Установка SHADER</h2>
              <ol className="land__steps">
                <li><span className="land__ico"><Download size={18} aria-hidden="true" /></span> Дождитесь загрузки SHADER.apk и откройте файл — из шторки уведомлений или «Загрузок»</li>
                <li><span className="land__ico"><ShieldCheck size={18} aria-hidden="true" /></span> Если Android спросит — разрешите установку из этого браузера и вернитесь назад</li>
                <li><span className="land__ico"><Check size={18} aria-hidden="true" /></span> Нажмите «Установить» и откройте SHADER</li>
              </ol>
              <p className="land__hint">Браузер и Play Защита предупреждают о любом приложении не из Google Play — это обычная проверка. Новые версии SHADER предложит установить само.</p>
              <a className="land__btn land__btn--ghost" href={apkUrl} rel="noopener noreferrer">
                <Download size={18} aria-hidden="true" /> Скачать ещё раз
              </a>
            </>
          )}
          {sheet === 'qr' && (
            <>
              <h2 id="land-sheet-title">SHADER на телефон</h2>
              <p className="land__hint">Наведите камеру телефона на код — откроется эта страница. На Android там будет «Скачать для Android», на iPhone — «Установить на iPhone».</p>
              <Qr data={qr} />
              <p className="land__hint land__hint--host">{host}</p>
              <p className="land__hint">Android — приложение SHADER · iPhone — значок на экране «Домой» · бесплатно</p>
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}

function Qr({ data }: { data: boolean[][] }) {
  const n = data.length;
  let d = '';
  data.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; }));
  return (
    <svg className="land__qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label="QR-код со ссылкой на SHADER" shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" rx={1.5} />
      <path d={d} fill="#060607" />
    </svg>
  );
}
