import { ArrowRight, Compass, Gamepad2, Mic, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { useSession } from '../lib/session';
import { Bat3D } from '../ui/brand';
import { Button } from '../ui/kit';

const CATEGORIES = [
  { name: 'GTA RP', note: 'Семьи, фракции, сервера', tone: '#c9bdf2' },
  { name: 'Игровые сообщества', note: 'Minecraft, Rust, CS2', tone: '#bcd6ee' },
  { name: 'Разработка', note: 'Код, дизайн, моды', tone: '#b6dcc8' },
  { name: 'Развлечения', note: 'Музыка, кино, общение', tone: '#e7b7bd' },
];

const ROADMAP = [
  { v: '0.1', title: 'Фундамент', items: ['Фирменный стиль', 'Регистрация и вход', 'Двухфакторная защита и ключи доступа', 'Профили и оформление'], now: true },
  { v: '0.2', title: 'Общение', items: ['Друзья', 'Личные сообщения', 'Уведомления', 'Файлы и картинки'] },
  { v: '0.3', title: 'Голос и сообщества', items: ['Голосовые звонки', 'Голосовые каналы', 'Сообщества', 'Роли и права'] },
  { v: '1.0', title: 'Полная версия', items: ['Полная кастомизация', 'Мини-игры и активности', 'Расширенные настройки'] },
];

export function Home() {
  const { me, go } = useSession();
  const hour = new Date().getHours();
  const hello = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  return (
    <div className="home">
      <section className="hero">
        <div className="hero__text">
          <p className="eyebrow">{hello}, {me.displayName}</p>
          <h1>
            SHADER
            <span>Больше, чем просто платформа</span>
          </h1>
          <p className="muted">Общение, сообщества и игры в одном приложении. Сейчас — версия 0.1: аккаунт, защита и профиль уже работают.</p>
          <div className="hero__actions">
            <Button onClick={() => go({ name: 'settings', tab: 'profile' })}>
              Оформить профиль <ArrowRight size={16} />
            </Button>
            {!me.security.mfa && (
              <Button variant="ghost" onClick={() => go({ name: 'settings', tab: 'security' })}>
                <ShieldCheck size={16} /> Включить 2FA
              </Button>
            )}
          </div>
        </div>
        <div className="hero__art" aria-hidden="true">
          <div className="hero__ring" />
          <Bat3D width={420} />
        </div>
      </section>

      <section>
        <div className="row-head">
          <h2>Сообщества по интересам</h2>
          <span className="tag">в версии 0.3</span>
        </div>
        <div className="cats">
          {CATEGORIES.map((c) => (
            <article key={c.name} className="cat" style={{ ['--tone' as string]: c.tone }}>
              <span className="cat__icon" aria-hidden="true">
                {c.name === 'GTA RP' ? <Users size={20} /> : c.name === 'Разработка' ? <Sparkles size={20} /> : c.name === 'Развлечения' ? <Mic size={20} /> : <Gamepad2 size={20} />}
              </span>
              <b>{c.name}</b>
              <small>{c.note}</small>
            </article>
          ))}
        </div>
      </section>

      <section>
        <div className="row-head">
          <h2>Дорожная карта</h2>
          <button type="button" className="link" onClick={() => go({ name: 'communities' })}>
            <Compass size={15} /> Подробнее
          </button>
        </div>
        <ol className="roadmap">
          {ROADMAP.map((r) => (
            <li key={r.v} className="roadmap__step" data-now={r.now || undefined}>
              <span className="roadmap__v">{r.v}</span>
              <b>{r.title}</b>
              <ul>
                {r.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
