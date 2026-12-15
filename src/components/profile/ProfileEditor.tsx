'use client';

import { Camera, LoaderCircle, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useRef, useState } from 'react';
import { removeAvatar, saveProfile } from '@/app/actions/profile';
import { Avatar } from '@/components/Avatar';
import { prepareImage } from '@/lib/image-client';
import { SERVERS } from '@/lib/servers';
import { FRAME_LABEL, FRAMES, type Frame } from '@/lib/types';
import { keepValues } from '@/lib/form-client';

const MAX_BYTES = 4 * 1024 * 1024;
const BIO_MAX = 300;

type Props = {
  nick: string;
  avatar: string | null;
  frame: Frame;
  gameName: string | null;
  staticId: string | null;
  mainServer: string | null;
  discord: string | null;
  discordLinked: boolean;
  bio: string | null;
};

export function ProfileEditor(p: Props) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveProfile, undefined);
  const [frame, setFrame] = useState<Frame>(p.frame);
  const [bio, setBio] = useState(p.bio ?? '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const ready = await prepareImage(file).catch(() => null);
      if (!ready) return setPhotoError('Не получилось открыть файл. Нужна картинка: JPG, PNG или WebP.');
      if (ready.size > MAX_BYTES) return setPhotoError('Фото больше 4 МБ');
      const body = new FormData();
      body.set('avatar', ready);
      const res = await fetch('/api/profile/avatar', { method: 'POST', body });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return setPhotoError(data.error ?? 'Не удалось загрузить фото');
      router.refresh();
    } catch {
      setPhotoError('Нет связи с сервером, попробуйте ещё раз');
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function dropPhoto() {
    setPhotoBusy(true);
    await removeAvatar().catch(() => null);
    setPhotoBusy(false);
    router.refresh();
  }

  return (
    <section className="panel panel--pad profile-edit" aria-labelledby="pe-title">
      <h2 className="h-card" id="pe-title">Оформление</h2>

      <div className="photo-row">
        <div className="photo-row__pic" data-busy={photoBusy || undefined}>
          <Avatar nick={p.nick} src={p.avatar} frame={frame} size={112} />
          {photoBusy && <LoaderCircle className="spin" size={28} aria-label="Загрузка" />}
        </div>
        <div className="photo-row__side">
          <p className="small muted">Квадратное фото или скрин персонажа. JPG, PNG или WebP до 4 МБ — обрежем по центру.</p>
          <div className="photo-row__btns">
            <label className="btn btn--ghost btn--sm" aria-disabled={photoBusy || undefined}>
              <Camera size={16} /> {p.avatar ? 'Заменить фото' : 'Загрузить фото'}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={photoBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload(f);
                }}
              />
            </label>
            {p.avatar && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={dropPhoto} disabled={photoBusy}>
                <Trash2 size={16} /> Убрать
              </button>
            )}
          </div>
          <p className="form-error" role="alert">{photoError}</p>
        </div>
      </div>

      <form onSubmit={keepValues(action)} className="profile-form">
        <fieldset className="frames">
          <legend className="field__label">Рамка</legend>
          <div className="frames__row">
            {FRAMES.map((f) => (
              <label key={f} className="frame-pick" data-frame={f}>
                <input type="radio" name="frame" value={f} checked={frame === f} onChange={() => setFrame(f)} />
                <span className="frame-pick__dot" aria-hidden="true" />
                <span className="frame-pick__name">{FRAME_LABEL[f]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="form-grid">
          <label className="field">
            <span className="field__label">Имя в игре</span>
            <input className="input" name="game_name" key={p.gameName ?? ''} defaultValue={p.gameName ?? ''} maxLength={32} placeholder="Ivan Arrestov" autoComplete="off" />
          </label>
          <label className="field">
            <span className="field__label">Статик</span>
            <input className="input mono" name="static_id" defaultValue={p.staticId ?? ''} maxLength={7} inputMode="numeric" pattern="\d{1,7}" placeholder="12345" />
          </label>
          <label className="field">
            <span className="field__label">Основной сервер</span>
            <select className="select" name="main_server" defaultValue={p.mainServer ?? ''}>
              <option value="">Не указан</option>
              {SERVERS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Discord</span>
            <input
              className="input"
              name="discord"
              key={p.discord ?? ''}
              defaultValue={p.discord ?? ''}
              maxLength={40}
              placeholder="nickname"
              autoComplete="off"
              readOnly={p.discordLinked}
              title={p.discordLinked ? 'Берётся из привязанного Discord' : undefined}
            />
          </label>
        </div>

        <label className="field">
          <span className="field__label">
            О себе <span className="char-count">{bio.length} / {BIO_MAX}</span>
          </span>
          <textarea className="textarea" name="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={BIO_MAX} rows={4} placeholder="Пара слов о персонаже" />
        </label>

        <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
        <button type="submit" className="btn btn--accent" disabled={pending}>
          <Save size={18} /> {pending ? 'Сохраняем…' : 'Сохранить'}
        </button>
      </form>
    </section>
  );
}
