'use client';

import { ArrowDown, ArrowUp, Ban, Check, Clock, Menu, Minus, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import {
  shBan, shCreateChannel, shCreateRole, shDeleteChannel, shDeleteRole, shMoveChannel, shMoveRole, shSaveChannel, shSaveRole,
  shSaveServer, shSetMemberRole, shSetOverwrite, shSyncChannel, shTimeout, shUnban,
} from '@/app/actions/shader-admin';
import { Avatar } from '@/components/Avatar';
import { CHANNEL_PERMS, P, PERM_INFO, ROLE_COLORS, type PermKey } from '@/lib/shader/perms';
import type { ShChannel, ShMember, ShRole } from '@/lib/shader/server';
import { channelIcon, useServer } from './ServerApp';

type Can = { server: boolean; roles: boolean; channels: boolean; moderate: boolean; ban: boolean };
type BanRow = { userId: number; nick: string; reason: string; by: string | null; at: string };
type Props = {
  serverId: number; ownerId: number | null; name: string; about: string; icon: string | null; can: Can; base: number; top: number; isOwner: boolean; meId: number;
  roles: ShRole[]; channels: ShChannel[]; members: ShMember[]; bans: BanRow[];
};
type Tab = 'overview' | 'roles' | 'channels' | 'members' | 'bans';
type Result = { ok: boolean; error?: string };

const TAB_LABEL: Record<Tab, string> = { overview: 'Обзор', roles: 'Роли', channels: 'Каналы', members: 'Участники', bans: 'Баны' };

export function ServerSettings(props: Props) {
  const { can } = props;
  const s = useServer();
  const router = useRouter();
  const tabs = (['overview', 'roles', 'channels', 'members', 'bans'] as Tab[]).filter((t) =>
    t === 'overview' ? can.server : t === 'roles' ? can.roles : t === 'channels' ? can.channels : t === 'members' ? can.roles || can.moderate || can.ban : can.ban,
  );
  const [tab, setTab] = useState<Tab>(tabs[0]);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const run = (fn: () => Promise<Result>, okText = 'Сохранено') =>
    start(async () => {
      const r = await fn();
      setNote(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? 'Ошибка' });
      if (r.ok) router.refresh();
    });
  const mayRole = (r: ShRole) => props.isOwner || r.isEveryone || r.position < props.top;

  return (
    <div className="sh-chan sh-settings">
      <header className="sh-chanhead">
        <button type="button" className="icon-btn sh-only-mobile" aria-label="Каналы" onClick={s.openChannels}><Menu size={20} /></button>
        <h1 className="sh-chanhead__name">Настройки сервера</h1>
      </header>
      <div className="sh-settings__body">
        <nav className="sh-tabs" aria-label="Разделы настроек">
          {tabs.map((t) => (
            <button key={t} type="button" className="sh-tabs__btn" aria-current={tab === t ? 'page' : undefined} onClick={() => { setTab(t); setNote(null); }}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </nav>
        {note && <p className={note.ok ? 'sh-note sh-note--ok' : 'form-error'} role="status">{note.text}</p>}
        {tab === 'overview' && <Overview {...props} pending={pending} run={run} />}
        {tab === 'roles' && <Roles {...props} pending={pending} run={run} mayRole={mayRole} />}
        {tab === 'channels' && <Channels {...props} pending={pending} run={run} mayRole={mayRole} />}
        {tab === 'members' && <Members {...props} pending={pending} run={run} mayRole={mayRole} />}
        {tab === 'bans' && <Bans {...props} pending={pending} run={run} />}
      </div>
    </div>
  );
}

type Sub = Props & { pending: boolean; run: (fn: () => Promise<Result>, okText?: string) => void; mayRole?: (r: ShRole) => boolean };

function Overview({ serverId, name, about, icon, pending, run }: Sub) {
  const [preview, setPreview] = useState<string | null>(icon);
  const [clear, setClear] = useState(false);
  return (
    <form className="sh-form sh-card" action={(f) => run(() => shSaveServer(serverId, f))}>
      <div className="sh-iconpick">
        <span className="sh-iconpick__img" aria-hidden="true">
          {preview && !clear ? <img src={preview} alt="" width={88} height={88} /> : <b>{name.slice(0, 1)}</b>}
        </span>
        <span className="sh-iconpick__body">
          <b>Аватарка сервера</b>
          <span className="sh-muted">Видна на главной и в списке серверов. PNG, JPG или WebP до 2 МБ.</span>
          <span className="sh-iconpick__btns">
            <label className="btn btn--ghost btn--sm">
              Выбрать картинку
              <input type="file" name="icon" accept="image/png,image/jpeg,image/webp,image/gif" hidden
                onChange={(e) => { const f = e.target.files?.[0]; if (f) { setPreview(URL.createObjectURL(f)); setClear(false); } }} />
            </label>
            {preview && !clear && <button type="button" className="btn btn--ghost btn--sm" onClick={() => setClear(true)}>Убрать</button>}
          </span>
          {clear && <input type="hidden" name="iconClear" value="1" />}
        </span>
      </div>
      <label className="field"><span className="field__label">Название сервера</span><input className="input" name="name" defaultValue={name} minLength={2} maxLength={40} required /></label>
      <label className="field"><span className="field__label">Описание</span><textarea className="textarea" name="about" defaultValue={about} maxLength={300} rows={3} /></label>
      <div className="sh-form__actions"><button className="btn btn--accent btn--sm" disabled={pending}><Save size={16} /> Сохранить</button></div>
    </form>
  );
}

// ── Роли ──

function Roles({ serverId, roles, base, isOwner, pending, run, mayRole, members }: Sub) {
  const sorted = useMemo(() => [...roles].sort((a, b) => b.position - a.position), [roles]);
  const [selId, setSelId] = useState<number>(sorted.find((r) => !r.isEveryone)?.id ?? sorted[0].id);
  const sel = sorted.find((r) => r.id === selId) ?? sorted[0];
  const movable = sorted.filter((r) => !r.isEveryone);
  const count = (id: number) => members.filter((m) => m.roleIds.includes(id)).length;
  return (
    <div className="sh-split">
      <div className="sh-split__list">
        <button type="button" className="btn btn--ghost btn--sm btn--block" disabled={pending} onClick={() => run(async () => {
          const r = await shCreateRole(serverId);
          if (r.ok && r.id) setSelId(r.id);
          return r;
        }, 'Роль создана')}>
          <Plus size={16} /> Создать роль
        </button>
        <ul className="sh-rolelist">
          {sorted.map((r) => {
            const i = movable.findIndex((x) => x.id === r.id);
            return (
              <li key={r.id} aria-current={r.id === sel.id ? 'true' : undefined}>
                <button type="button" className="sh-rolelist__pick" onClick={() => setSelId(r.id)}>
                  <i style={{ background: r.color ?? '#9aa3ad' }} aria-hidden="true" />
                  <span>{r.name}</span>
                  {!r.isEveryone && <small className="sh-muted">{count(r.id)}</small>}
                </button>
                {!r.isEveryone && mayRole!(r) && (
                  <span className="sh-rolelist__moves">
                    <button type="button" aria-label={`Поднять ${r.name}`} disabled={pending || i === 0 || !mayRole!(movable[i - 1])} onClick={() => run(() => shMoveRole(serverId, r.id, 1), 'Порядок изменён')}><ArrowUp size={14} /></button>
                    <button type="button" aria-label={`Опустить ${r.name}`} disabled={pending || i === movable.length - 1} onClick={() => run(() => shMoveRole(serverId, r.id, -1), 'Порядок изменён')}><ArrowDown size={14} /></button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="sh-muted sh-small">Выше в списке — выше роль. Роль может управлять только ролями ниже себя. Автоматически выдаётся только @everyone.</p>
      </div>
      <RoleEditor key={sel.id + ':' + sel.perms + ':' + sel.name + ':' + sel.color} role={sel} serverId={serverId} base={base} isOwner={isOwner} editable={mayRole!(sel)} pending={pending} run={run} />
    </div>
  );
}

function RoleEditor({ role, serverId, base, isOwner, editable, pending, run }: { role: ShRole; serverId: number; base: number; isOwner: boolean; editable: boolean; pending: boolean; run: Sub['run'] }) {
  const [color, setColor] = useState(role.color ?? '');
  const [perms, setPerms] = useState(role.perms);
  const iHave = (bit: number) => isOwner || (base & P.ADMIN) !== 0 || (base & bit) === bit;
  const groups = ['Общие', 'Текст', 'Голос', 'Управление'] as const;
  return (
    <form className="sh-form sh-card sh-split__main" action={(f) => run(() => shSaveRole(serverId, role.id, f))}>
      <h2 className="sh-h2">{role.isEveryone ? '@everyone — права всех участников' : `Роль «${role.name}»`}</h2>
      {!editable && <p className="sh-note">Эта роль выше вашей или равна ей — менять её нельзя.</p>}
      <fieldset disabled={!editable || pending} className="sh-fieldset">
        {!role.isEveryone && (
          <>
            <label className="field"><span className="field__label">Название</span><input className="input" name="name" defaultValue={role.name} maxLength={32} required /></label>
            <div className="field">
              <span className="field__label">Цвет</span>
              <div className="sh-swatches">
                <button type="button" className="sh-swatch sh-swatch--none" aria-pressed={!color} aria-label="Без цвета" onClick={() => setColor('')} />
                {ROLE_COLORS.map((c) => (
                  <button key={c} type="button" className="sh-swatch" style={{ background: c }} aria-pressed={color === c} aria-label={c} onClick={() => setColor(c)} />
                ))}
                <input type="color" className="sh-swatch sh-swatch--pick" value={color || '#9aa3ad'} onChange={(e) => setColor(e.target.value)} aria-label="Свой цвет" />
              </div>
              <input type="hidden" name="color" value={color} />
            </div>
            <label className="sh-check"><input type="checkbox" name="hoist" defaultChecked={role.hoist} /> Показывать участников с этой ролью отдельно</label>
            <label className="sh-check"><input type="checkbox" name="self" defaultChecked={role.selfAssign} /> Участники могут взять роль сами в #give-roles (только роли без прав)</label>
          </>
        )}
        {groups.map((g) => (
          <section key={g} className="sh-perms">
            <h3 className="sh-perms__title">{g}</h3>
            {PERM_INFO.filter((p) => p.group === g).map((p) => {
              const bit = P[p.key];
              const on = (perms & bit) === bit;
              return (
                <label key={p.key} className="sh-perm" data-locked={!iHave(bit) ? '' : undefined}>
                  <span>
                    <b>{p.title}</b>
                    <small className="sh-muted">{p.hint}{!iHave(bit) ? ' — у вас этого права нет' : ''}</small>
                  </span>
                  <input type="checkbox" className="sh-switch" name="perm" value={bit} checked={on} disabled={!iHave(bit) && !on}
                    onChange={(e) => setPerms((x) => (e.target.checked ? x | bit : x & ~bit))} />
                </label>
              );
            })}
          </section>
        ))}
        <div className="sh-form__actions">
          <button className="btn btn--accent btn--sm"><Save size={16} /> Сохранить</button>
          {!role.isEveryone && (
            <button type="button" className="btn btn--danger btn--sm" onClick={() => confirm(`Удалить роль «${role.name}»?`) && run(() => shDeleteRole(serverId, role.id), 'Роль удалена')}>
              <Trash2 size={16} /> Удалить роль
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}

// ── Каналы ──

const KIND_NAME = { category: 'Категория', text: 'Текстовый', voice: 'Голосовой', roles: 'Выбор ролей' } as const;

function Channels({ serverId, channels, roles, base, isOwner, pending, run, mayRole }: Sub) {
  const cats = channels.filter((c) => c.kind === 'category').sort((a, b) => a.position - b.position);
  const byPos = (a: ShChannel, b: ShChannel) => (a.kind === 'voice' ? 1 : 0) - (b.kind === 'voice' ? 1 : 0) || a.position - b.position;
  const loose = channels.filter((c) => c.parentId === null && c.kind !== 'category').sort(byPos);
  const [selId, setSelId] = useState<number | null>(loose[0]?.id ?? cats[0]?.id ?? null);
  const sel = channels.find((c) => c.id === selId) ?? null;
  const row = (c: ShChannel, sibs: ShChannel[]) => {
    const i = sibs.indexOf(c);
    return (
      <li key={c.id} aria-current={c.id === selId ? 'true' : undefined} data-cat={c.kind === 'category' ? '' : undefined}>
        <button type="button" className="sh-rolelist__pick" onClick={() => setSelId(c.id)}>
          {c.kind !== 'category' && channelIcon(c.kind, 15)}
          <span>{c.emoji}{c.name}</span>
        </button>
        <span className="sh-rolelist__moves">
          <button type="button" aria-label={`Выше: ${c.name}`} disabled={pending || i === 0} onClick={() => run(() => shMoveChannel(serverId, c.id, 1), 'Порядок изменён')}><ArrowUp size={14} /></button>
          <button type="button" aria-label={`Ниже: ${c.name}`} disabled={pending || i === sibs.length - 1} onClick={() => run(() => shMoveChannel(serverId, c.id, -1), 'Порядок изменён')}><ArrowDown size={14} /></button>
        </span>
      </li>
    );
  };
  return (
    <div className="sh-split">
      <div className="sh-split__list">
        <NewChannel serverId={serverId} cats={cats} pending={pending} run={run} />
        <ul className="sh-rolelist">
          {loose.map((c) => row(c, loose))}
          {cats.map((cat) => {
            const kids = channels.filter((c) => c.parentId === cat.id).sort(byPos);
            const sameKind = (c: ShChannel) => kids.filter((k) => (k.kind === 'voice') === (c.kind === 'voice'));
            return [row(cat, cats), ...kids.map((c) => <ul key={`k${c.id}`} className="sh-rolelist sh-rolelist--kids">{row(c, sameKind(c))}</ul>)];
          })}
        </ul>
      </div>
      {sel ? (
        <ChannelEditor key={sel.id + ':' + JSON.stringify(sel.overwrites) + sel.name + sel.parentId} channel={sel} channels={channels} cats={cats} roles={roles} serverId={serverId} base={base} isOwner={isOwner} mayRole={mayRole!} pending={pending} run={run} onDeleted={() => setSelId(null)} />
      ) : (
        <p className="sh-muted">Выберите канал слева.</p>
      )}
    </div>
  );
}

function NewChannel({ serverId, cats, pending, run }: { serverId: number; cats: ShChannel[]; pending: boolean; run: Sub['run'] }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'text' | 'voice' | 'roles' | 'category'>('text');
  if (!open) return <button type="button" className="btn btn--ghost btn--sm btn--block" onClick={() => setOpen(true)}><Plus size={16} /> Создать канал</button>;
  return (
    <form className="sh-form sh-card" action={(f) => { run(() => shCreateChannel(serverId, f), 'Канал создан'); setOpen(false); }}>
      <label className="field"><span className="field__label">Тип</span>
        <select className="select" name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          {Object.entries(KIND_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field"><span className="field__label">Название</span><input className="input" name="name" maxLength={32} required autoFocus /></label>
      {kind !== 'category' && (
        <label className="field"><span className="field__label">Категория</span>
          <select className="select" name="parent" defaultValue="">
            <option value="">Без категории</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <div className="sh-form__actions">
        <button className="btn btn--accent btn--sm" disabled={pending}><Check size={16} /> Создать</button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen(false)}>Отмена</button>
      </div>
    </form>
  );
}

function ChannelEditor({ channel, channels, cats, roles, serverId, base, isOwner, mayRole, pending, run, onDeleted }: {
  channel: ShChannel; channels: ShChannel[]; cats: ShChannel[]; roles: ShRole[]; serverId: number; base: number; isOwner: boolean;
  mayRole: (r: ShRole) => boolean; pending: boolean; run: Sub['run']; onDeleted: () => void;
}) {
  const parent = channel.parentId ? channels.find((c) => c.id === channel.parentId) : null;
  const shown = channel.synced && parent ? parent.overwrites : channel.overwrites;
  const sorted = [...roles].sort((a, b) => b.position - a.position);
  const [extra, setExtra] = useState<number[]>([]);
  const listed = sorted.filter((r) => r.isEveryone || shown.some((o) => o.roleId === r.id) || extra.includes(r.id));
  const addable = sorted.filter((r) => !listed.includes(r));
  const perms = CHANNEL_PERMS.filter((k) => channel.kind === 'voice' || channel.kind === 'category' ? true : k !== 'CONNECT' && k !== 'SPEAK');
  const iHave = (bit: number) => isOwner || (base & P.ADMIN) !== 0 || (base & bit) === bit;

  const setState = (role: ShRole, key: PermKey, state: 'allow' | 'deny' | 'inherit') => {
    const ow = shown.find((o) => o.roleId === role.id) ?? { roleId: role.id, allow: 0, deny: 0 };
    const bit = P[key];
    let allow = ow.allow & ~bit;
    let deny = ow.deny & ~bit;
    if (state === 'allow') allow |= bit;
    if (state === 'deny') deny |= bit;
    run(() => shSetOverwrite(serverId, channel.id, role.id, allow, deny), 'Права канала сохранены');
  };

  return (
    <div className="sh-split__main">
      <form className="sh-form sh-card" action={(f) => run(() => shSaveChannel(serverId, channel.id, f))}>
        <h2 className="sh-h2">{KIND_NAME[channel.kind]}: {channel.emoji}{channel.name}</h2>
        <div className="sh-form__row">
          <label className="field"><span className="field__label">Название</span><input className="input" name="name" defaultValue={channel.name} maxLength={32} required /></label>
          {channel.kind !== 'category' && (
            <label className="field sh-field--emoji"><span className="field__label">Эмодзи</span><input className="input" name="emoji" defaultValue={channel.emoji} maxLength={8} /></label>
          )}
        </div>
        {channel.kind !== 'category' && (
          <>
            <label className="field"><span className="field__label">Описание</span><input className="input" name="topic" defaultValue={channel.topic} maxLength={200} /></label>
            <label className="field"><span className="field__label">Категория</span>
              <select className="select" name="parent" defaultValue={channel.parentId ?? ''}>
                <option value="">Без категории</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </>
        )}
        <div className="sh-form__actions">
          <button className="btn btn--accent btn--sm" disabled={pending}><Save size={16} /> Сохранить</button>
          <button type="button" className="btn btn--danger btn--sm" disabled={pending} onClick={() => {
            if (!confirm(`Удалить «${channel.name}»?${channel.kind === 'category' ? ' Каналы останутся без категории.' : ' Сообщения удалятся.'}`)) return;
            run(() => shDeleteChannel(serverId, channel.id), 'Удалено');
            onDeleted();
          }}><Trash2 size={16} /> Удалить</button>
        </div>
      </form>

      <section className="sh-card sh-ow">
        <div className="sh-ow__head">
          <h3 className="sh-h3">Права в канале</h3>
          {channel.synced && parent ? (
            <span className="sh-tag">как в категории «{parent.name}»</span>
          ) : parent ? (
            <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => shSyncChannel(serverId, channel.id), 'Права как в категории')}>
              <RefreshCw size={14} /> Как в категории
            </button>
          ) : null}
        </div>
        <p className="sh-muted sh-small">✓ — разрешить, ✕ — запретить, «—» — как у роли на сервере{parent ? ' (или в категории)' : ''}. Сначала действует @everyone, потом остальные роли.</p>
        <div className="sh-ow__table" role="table" style={{ '--cols': perms.length } as React.CSSProperties}>
          <div className="sh-ow__row sh-ow__row--head" role="row">
            <span role="columnheader">Роль</span>
            {perms.map((k) => <span key={k} role="columnheader">{PERM_INFO.find((p) => p.key === k)!.title}</span>)}
          </div>
          {listed.map((r) => {
            const ow = shown.find((o) => o.roleId === r.id);
            const ok = mayRole(r);
            return (
              <div key={r.id} className="sh-ow__row" role="row">
                <span role="cell" className="sh-ow__role"><i style={{ background: r.color ?? '#9aa3ad' }} aria-hidden="true" />{r.name}</span>
                {perms.map((k) => {
                  const bit = P[k];
                  const st = ow && (ow.allow & bit) ? 'allow' : ow && (ow.deny & bit) ? 'deny' : 'inherit';
                  const dis = pending || !ok || !iHave(bit);
                  return (
                    <span key={k} role="cell" className="sh-tri" data-state={st}>
                      <button type="button" aria-label={`${r.name}: запретить «${PERM_INFO.find((p) => p.key === k)!.title}»`} aria-pressed={st === 'deny'} disabled={dis} onClick={() => setState(r, k, 'deny')}><X size={14} /></button>
                      <button type="button" aria-label={`${r.name}: как на сервере`} aria-pressed={st === 'inherit'} disabled={dis} onClick={() => setState(r, k, 'inherit')}><Minus size={14} /></button>
                      <button type="button" aria-label={`${r.name}: разрешить «${PERM_INFO.find((p) => p.key === k)!.title}»`} aria-pressed={st === 'allow'} disabled={dis} onClick={() => setState(r, k, 'allow')}><Check size={14} /></button>
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
        {addable.length > 0 && (
          <label className="field sh-ow__add">
            <span className="field__label">Добавить роль</span>
            <select className="select" value="" onChange={(e) => e.target.value && setExtra((x) => [...x, Number(e.target.value)])}>
              <option value="">Выберите роль…</option>
              {addable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        )}
      </section>
    </div>
  );
}

// ── Участники ──

function Members({ serverId, ownerId, meId, members, roles, can, top, isOwner, pending, run, mayRole }: Sub) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const sorted = [...roles].filter((r) => !r.isEveryone).sort((a, b) => b.position - a.position);
  const topOf = (m: ShMember) => (m.id === ownerId ? Infinity : Math.max(0, ...roles.filter((r) => m.roleIds.includes(r.id)).map((r) => r.position)));
  const list = members.filter((m) => m.nick.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="sh-card sh-mem">
      <label className="sh-search"><Search size={16} aria-hidden="true" /><input className="input" placeholder="Найти по нику" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Найти участника" /></label>
      <ul className="sh-mem__list">
        {list.map((m) => {
          const above = m.id !== meId && m.id !== ownerId && (isOwner || topOf(m) < top);
          return (
            <li key={m.id} className="sh-mem__item">
              <button type="button" className="sh-mem__row" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                <Avatar nick={m.nick} src={m.avatar} size={32} />
                <b>{m.nick}</b>
                <span className="sh-mem__roles">
                  {sorted.filter((r) => m.roleIds.includes(r.id)).map((r) => (
                    <span key={r.id} className="sh-rolechip" style={{ '--role': r.color ?? '#9aa3ad' } as React.CSSProperties}>{r.name}</span>
                  ))}
                  {m.id === ownerId && <span className="sh-tag">владелец</span>}
                  {m.timeoutUntil && <span className="sh-tag"><Clock size={12} /> тайм-аут</span>}
                </span>
              </button>
              {open === m.id && (
                <div className="sh-mem__panel">
                  {can.roles && (
                    <div className="sh-mem__block">
                      <span className="field__label">Роли</span>
                      <div className="sh-mem__toggles">
                        {sorted.map((r) => {
                          const on = m.roleIds.includes(r.id);
                          return (
                            <button key={r.id} type="button" className="sh-rolechip sh-rolechip--btn" aria-pressed={on} disabled={pending || !mayRole!(r)}
                              style={{ '--role': r.color ?? '#9aa3ad' } as React.CSSProperties}
                              onClick={() => run(() => shSetMemberRole(serverId, m.id, r.id, !on), on ? `Роль «${r.name}» снята` : `Роль «${r.name}» выдана`)}>
                              {on ? <Check size={12} /> : <Plus size={12} />} {r.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {can.moderate && above && (
                    <div className="sh-mem__block">
                      <span className="field__label">Тайм-аут</span>
                      <div className="sh-mem__toggles">
                        {(['5m', '1h', '1d', '1w'] as const).map((t) => (
                          <button key={t} type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => shTimeout(serverId, m.id, t), 'Тайм-аут выдан')}>
                            {{ '5m': '5 минут', '1h': '1 час', '1d': '1 день', '1w': 'Неделя' }[t]}
                          </button>
                        ))}
                        {m.timeoutUntil && <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => shTimeout(serverId, m.id, 'off'), 'Тайм-аут снят')}>Снять</button>}
                      </div>
                    </div>
                  )}
                  {can.ban && above && (
                    <form className="sh-mem__block sh-mem__ban" action={(f) => { if (confirm(`Забанить ${m.nick} на сервере?`)) run(() => shBan(serverId, m.id, String(f.get('reason') ?? '')), `${m.nick} забанен`); }}>
                      <input className="input" name="reason" placeholder="Причина (необязательно)" maxLength={200} aria-label="Причина бана" />
                      <button className="btn btn--danger btn--sm" disabled={pending}><Ban size={16} /> Забанить</button>
                    </form>
                  )}
                  {!above && m.id !== meId && <p className="sh-muted sh-small">Роль участника не ниже вашей — тайм-аут и бан недоступны.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Bans({ serverId, bans, pending, run }: Sub) {
  if (bans.length === 0) return <p className="sh-muted sh-card">Банов нет.</p>;
  return (
    <ul className="sh-card sh-mem__list">
      {bans.map((b) => (
        <li key={b.userId} className="sh-mem__row sh-ban">
          <b>{b.nick}</b>
          <span className="sh-muted">{b.reason || 'без причины'}{b.by ? ` · ${b.by}` : ''} · {new Date(b.at).toLocaleDateString('ru-RU')}</span>
          <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => shUnban(serverId, b.userId), `${b.nick} разбанен`)}>Разбанить</button>
        </li>
      ))}
    </ul>
  );
}
