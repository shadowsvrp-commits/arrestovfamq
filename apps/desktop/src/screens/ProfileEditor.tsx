import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { type FormEvent, useMemo, useRef, useState } from 'react';
import { api, patch } from '../lib/api';
import { useSession } from '../lib/session';
import { EFFECT_LABEL, EFFECTS, FRAME_LABEL, FRAMES, STATUS_LABEL, THEME_LABEL, THEMES, type Link, type Me, type PublicUser, type Status } from '../lib/types';
import { Button, Field, IconButton, toast } from '../ui/kit';
import { ProfileCard } from './Profile';
import { errText } from './Settings';

const ACCENTS = ['#d7dae0', '#c9bdf2', '#bcd6ee', '#b6dcc8', '#e7b7bd', '#e8d3a7', '#9aa0aa'];
const BANNERS = ['#1c1d22', '#17141f', '#121a22', '#14201a', '#221416', '#0b0b0d'];

const formOf = (me: Me) => ({
  displayName: me.displayName,
  bio: me.profile.bio,
  status: me.profile.status as Status,
  statusText: me.profile.statusText,
  links: me.profile.links as Link[],
  accent: me.profile.accent,
  bannerColor: me.profile.bannerColor,
  frame: me.profile.frame,
  theme: me.profile.theme,
  effect: me.profile.effect,
});

/** Редактор профиля с живым предпросмотром. */
export function ProfileEditor() {
  const { me, setMe } = useSession();
  const p = me.profile;
  const [f, setF] = useState(() => formOf(me));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState<'avatar' | 'banner' | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(formOf(me));

  const preview: PublicUser = useMemo(
    () => ({
      id: me.id,
      username: me.username,
      displayName: f.displayName || me.username,
      joinedAt: me.createdAt,
      self: true,
      badges: me.badges,
      profile: { ...p, ...f, status: f.status, presence: f.status === 'invisible' ? 'offline' : f.status, links: f.links.filter((l) => l.label && l.url) },
    }),
    [f, me, p],
  );

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const next = await patch<Me>('/me/profile', { ...f, links: f.links.filter((l) => l.label || l.url) });
      setMe(next);
      setF(formOf(next)); // сервер мог нормализовать значения (пробелы, адреса)
      toast('Профиль сохранён');
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function upload(kind: 'avatar' | 'banner', file: File | undefined) {
    if (!file) return;
    const max = kind === 'avatar' ? 8 : 10;
    if (file.size > max << 20) return toast(`Файл больше ${max} МБ`, 'error');
    setUploading(kind);
    try {
      const form = new FormData();
      form.append('file', file);
      setMe(await api<Me>('POST', `/me/${kind}`, { form }));
      toast(kind === 'avatar' ? 'Аватар обновлён' : 'Баннер обновлён');
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      setUploading(null);
    }
  }
  async function clear(kind: 'avatar' | 'banner') {
    setMe(await api<Me>('DELETE', `/me/${kind}`));
  }
  const setLink = (i: number, k: keyof Link, v: string) => setF({ ...f, links: f.links.map((l, j) => (j === i ? { ...l, [k]: v } : l)) });

  return (
    <div className="editor">
      <form className="stack editor__form" onSubmit={save}>
        <h2 className="h2">Профиль</h2>
        <div className="card stack">
          <div className="uploads">
            <div>
              <b>Аватар</b>
              <small className="muted">JPG, PNG, WebP или GIF до 8 МБ. GIF остаётся анимированным.</small>
              <div className="row__actions">
                <Button type="button" variant="ghost" busy={uploading === 'avatar'} onClick={() => avatarInput.current?.click()}>
                  <ImagePlus size={15} /> Загрузить
                </Button>
                {p.avatar && (
                  <Button type="button" variant="quiet" onClick={() => clear('avatar')}>
                    <Trash2 size={15} /> Убрать
                  </Button>
                )}
              </div>
              <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden aria-label="Файл аватара" onChange={(e) => (void upload('avatar', e.target.files?.[0]), (e.target.value = ''))} />
            </div>
            <div>
              <b>Баннер</b>
              <small className="muted">Широкая картинка 1500×500, до 10 МБ.</small>
              <div className="row__actions">
                <Button type="button" variant="ghost" busy={uploading === 'banner'} onClick={() => bannerInput.current?.click()}>
                  <ImagePlus size={15} /> Загрузить
                </Button>
                {p.banner && (
                  <Button type="button" variant="quiet" onClick={() => clear('banner')}>
                    <Trash2 size={15} /> Убрать
                  </Button>
                )}
              </div>
              <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden aria-label="Файл баннера" onChange={(e) => (void upload('banner', e.target.files?.[0]), (e.target.value = ''))} />
            </div>
          </div>
        </div>

        <div className="card stack">
          <Field label="Отображаемое имя" value={f.displayName} maxLength={32} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
          <label className="field">
            <span className="field__label">О себе</span>
            <textarea className="textarea" rows={3} maxLength={190} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} placeholder="Пара слов о себе" />
            <span className="field__hint">{f.bio.length} / 190</span>
          </label>
          <div className="grid2">
            <label className="field">
              <span className="field__label">Статус</span>
              <select className="select" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Status })}>
                {(['online', 'idle', 'dnd', 'invisible'] as const).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <Field label="Чем заняты" placeholder="Например: играю в GTA RP" maxLength={60} value={f.statusText} onChange={(e) => setF({ ...f, statusText: e.target.value })} />
          </div>
        </div>

        <div className="card stack">
          <b>Ссылки</b>
          {f.links.map((l, i) => (
            <div key={i} className="link-row">
              <input className="input" aria-label={`Подпись ссылки ${i + 1}`} placeholder="Подпись" maxLength={24} value={l.label} onChange={(e) => setLink(i, 'label', e.target.value)} />
              <input className="input" aria-label={`Адрес ссылки ${i + 1}`} placeholder="https://…" value={l.url} onChange={(e) => setLink(i, 'url', e.target.value)} />
              <IconButton label="Убрать ссылку" onClick={() => setF({ ...f, links: f.links.filter((_, j) => j !== i) })}>
                <X size={16} />
              </IconButton>
            </div>
          ))}
          {f.links.length < 5 && (
            <Button type="button" variant="quiet" onClick={() => setF({ ...f, links: [...f.links, { label: '', url: 'https://' }] })}>
              <Plus size={15} /> Добавить ссылку
            </Button>
          )}
        </div>

        <div className="card stack">
          <b>Оформление профиля</b>
          <div className="field">
            <span className="field__label">Цвет акцента</span>
            <div className="swatches" role="radiogroup" aria-label="Цвет акцента">
              {ACCENTS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={f.accent === c} aria-label={c} className="swatch" style={{ background: c }} onClick={() => setF({ ...f, accent: c })} />
              ))}
              <input type="color" aria-label="Свой цвет акцента" value={f.accent} onChange={(e) => setF({ ...f, accent: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <span className="field__label">Фон баннера (если нет картинки)</span>
            <div className="swatches" role="radiogroup" aria-label="Фон баннера">
              {BANNERS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={f.bannerColor === c} aria-label={c} className="swatch" style={{ background: c }} onClick={() => setF({ ...f, bannerColor: c })} />
              ))}
              <input type="color" aria-label="Свой цвет баннера" value={f.bannerColor} onChange={(e) => setF({ ...f, bannerColor: e.target.value })} />
            </div>
          </div>
          <div className="grid3">
            <Choice label="Рамка аватара" value={f.frame} options={FRAMES} labels={FRAME_LABEL} onChange={(v) => setF({ ...f, frame: v })} />
            <Choice label="Тема профиля" value={f.theme} options={THEMES} labels={THEME_LABEL} onChange={(v) => setF({ ...f, theme: v })} />
            <Choice label="Эффект" value={f.effect} options={EFFECTS} labels={EFFECT_LABEL} onChange={(v) => setF({ ...f, effect: v })} />
          </div>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="savebar" data-dirty={dirty || undefined}>
          <span>{dirty ? 'Есть несохранённые изменения' : 'Всё сохранено'}</span>
          <Button type="submit" busy={busy} disabled={!dirty}>
            Сохранить
          </Button>
        </div>
      </form>
      <aside className="editor__preview" aria-label="Предпросмотр">
        <p className="eyebrow">Так вас видят другие</p>
        <ProfileCard user={preview} />
      </aside>
    </div>
  );
}

function Choice<T extends string>({ label, value, options, labels, onChange }: { label: string; value: T; options: readonly T[]; labels: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o]}
          </option>
        ))}
      </select>
    </label>
  );
}
