'use client';

/**
 * Участник сервера — как в Discord: клик по нику или аватару открывает карточку, правый клик — меню.
 * В карточке и меню — роли, тайм-аут, «выгнать» и «забанить», но только то, на что у вас есть право
 * и только для тех, чья роль ниже вашей. Сервер всё равно проверяет каждое действие сам.
 */

import {
  AtSign, Ban, Check, ChevronRight, Clock, Copy, Crown, DoorOpen, MessageCircle, Plus, ShieldAlert, Timer, TimerOff, UserRound, X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { shBan, shKick, shSetMemberRole, shTimeout } from '@/app/actions/shader-admin';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { has, P } from '@/lib/shader/perms';
import type { ShMember, ShRole } from '@/lib/shader/server';

export type Anchor = { x: number; y: number; w: number; h: number };
export type PopState = { userId: number; nick: string; avatar: string | null; anchor: Anchor; kind: 'card' | 'menu'; confirm?: 'kick' | 'ban' };

type Me = { id: number; base: number; top: number; isOwner: boolean };
type Props = {
  pop: PopState;
  me: Me;
  serverId: number;
  ownerId: number | null;
  roles: ShRole[];
  members: ShMember[];
  canMention: boolean;
  onClose: () => void;
  onOpen: (p: PopState) => void;
};

export const SPANS: [string, string][] = [
  ['60s', '60 секунд'],
  ['5m', '5 минут'],
  ['10m', '10 минут'],
  ['1h', '1 час'],
  ['1d', '1 день'],
  ['1w', '1 неделя'],
];

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Moscow' });
const untilFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });

/** Что я могу сделать с этим участником. */
function abilities(me: Me, ownerId: number | null, roles: ShRole[], m: ShMember | undefined) {
  const top = (ids: number[], id: number) => (id === ownerId ? Number.MAX_SAFE_INTEGER : Math.max(0, ...roles.filter((r) => ids.includes(r.id)).map((r) => r.position)));
  const above = !!m && m.id !== me.id && m.id !== ownerId && (me.isOwner || top(m.roleIds, m.id) < me.top);
  const assignable = roles.filter((r) => !r.isEveryone && (me.isOwner || r.position < me.top)).sort((a, b) => b.position - a.position);
  return {
    roles: !!m && has(me.base, P.MANAGE_ROLES) && assignable.length > 0,
    assignable,
    timeout: above && has(me.base, P.MODERATE),
    kick: above && (has(me.base, P.KICK) || has(me.base, P.BAN)),
    ban: above && has(me.base, P.BAN),
  };
}

/** Окно рядом с якорем, не выходя за экран. */
function usePlace(anchor: Anchor, kind: 'card' | 'menu', rev: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; flip: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const W = el.offsetWidth;
    const H = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left: number;
    let top: number;
    if (kind === 'menu') {
      left = anchor.x + W > vw - 8 ? anchor.x - W : anchor.x;
      top = anchor.y + H > vh - 8 ? Math.max(8, vh - H - 8) : anchor.y;
    } else {
      left = anchor.x + anchor.w + 12;
      if (left + W > vw - 8) left = anchor.x - W - 12;
      top = anchor.y;
      if (left < 8) {
        left = Math.min(Math.max(8, anchor.x), vw - W - 8);
        top = anchor.y + anchor.h + 8;
      }
      top = Math.min(Math.max(8, top), vh - H - 8);
    }
    setPos({ left: Math.max(8, left), top: Math.max(8, top), flip: left + W * 2 + 8 > vw });
  }, [anchor, kind, rev]);
  return { ref, pos };
}

export function MemberPop(props: Props) {
  const { pop, me, serverId, ownerId, roles, members, onClose } = props;
  const router = useRouter();
  const m = members.find((x) => x.id === pop.userId);
  const can = abilities(me, ownerId, roles, m);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const { ref, pos } = usePlace(pop.anchor, pop.kind, `${pop.userId}:${pop.confirm ?? ''}:${note?.text ?? ''}`);

  // Закрыть по Esc и по клику мимо.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('mousedown', down);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('mousedown', down);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose, ref]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okText: string, close = false) =>
    start(async () => {
      const r = await fn();
      setNote(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? 'Не получилось' });
      if (r.ok) {
        router.refresh();
        if (close) onClose();
      }
    });
  const setRole = (r: ShRole, on: boolean) => run(() => shSetMemberRole(serverId, pop.userId, r.id, on), on ? `Роль «${r.name}» выдана` : `Роль «${r.name}» снята`);
  const timeout = (span: string) => run(() => shTimeout(serverId, pop.userId, span), span === 'off' ? 'Тайм-аут снят' : 'Тайм-аут выдан');
  const mention = () => {
    window.dispatchEvent(new CustomEvent('sh:mention', { detail: pop.nick }));
    onClose();
  };
  const copy = () => {
    void navigator.clipboard?.writeText(pop.nick);
    onClose();
  };
  const style = pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 };

  if (pop.kind === 'menu') {
    const asCard = (confirm?: 'kick' | 'ban') => props.onOpen({ ...pop, kind: 'card', confirm });
    return (
      <div ref={ref} className="mp-menu" data-flip={pos?.flip ? '' : undefined} role="menu" aria-label={`Действия: ${pop.nick}`} style={style} onContextMenu={(e) => e.preventDefault()}>
        <button type="button" role="menuitem" onClick={() => asCard()}><UserRound size={16} /> Профиль</button>
        {pop.userId !== me.id && <button type="button" role="menuitem" onClick={() => { onClose(); router.push(`/shader/dm/${encodeURIComponent(pop.nick)}`); }}><MessageCircle size={16} /> Написать</button>}
        {props.canMention && <button type="button" role="menuitem" onClick={mention}><AtSign size={16} /> Упомянуть</button>}
        <button type="button" role="menuitem" onClick={copy}><Copy size={16} /> Копировать ник</button>
        {(can.roles || can.timeout || can.kick || can.ban) && <hr />}
        {can.roles && m && (
          <div className="mp-menu__sub">
            <button type="button" role="menuitem" aria-haspopup="menu"><span>Роли</span><ChevronRight size={16} /></button>
            <div className="mp-menu mp-menu--nested" role="menu" aria-label="Роли">
              {can.assignable.map((r) => {
                const on = m.roleIds.includes(r.id);
                return (
                  <button key={r.id} type="button" role="menuitemcheckbox" aria-checked={on} disabled={pending} onClick={() => setRole(r, !on)}>
                    <i className="mp-dot" style={{ background: r.color ?? '#9aa3ad' }} />
                    <span>{r.name}</span>
                    <span className="mp-check" data-on={on ? '' : undefined}>{on && <Check size={13} />}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {can.timeout && m && (m.timeoutUntil ? (
          <button type="button" role="menuitem" disabled={pending} onClick={() => timeout('off')}><TimerOff size={16} /> Снять тайм-аут</button>
        ) : (
          <div className="mp-menu__sub">
            <button type="button" role="menuitem" aria-haspopup="menu" className="mp-danger"><span><Timer size={16} /> Тайм-аут</span><ChevronRight size={16} /></button>
            <div className="mp-menu mp-menu--nested" role="menu" aria-label="Тайм-аут">
              {SPANS.map(([k, label]) => (
                <button key={k} type="button" role="menuitem" disabled={pending} onClick={() => timeout(k)}>{label}</button>
              ))}
            </div>
          </div>
        ))}
        {can.kick && <button type="button" role="menuitem" className="mp-danger" onClick={() => asCard('kick')}><DoorOpen size={16} /> Выгнать {pop.nick}</button>}
        {can.ban && <button type="button" role="menuitem" className="mp-danger" onClick={() => asCard('ban')}><Ban size={16} /> Забанить {pop.nick}</button>}
        {note && <p className={note.ok ? 'mp-note' : 'mp-note mp-note--err'} role="status">{note.text}</p>}
      </div>
    );
  }

  const myRoles = m ? roles.filter((r) => !r.isEveryone && m.roleIds.includes(r.id)).sort((a, b) => b.position - a.position) : [];
  const color = myRoles.find((r) => r.color)?.color ?? null;
  const missing = can.assignable.filter((r) => !m?.roleIds.includes(r.id));
  return (
    <div ref={ref} className="mp" role="dialog" aria-label={`Профиль: ${pop.nick}`} style={style}>
      <div className="mp__banner" style={color ? { background: `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 35%, #101014))` } : undefined} />
      <div className="mp__ava">
        <Avatar nick={pop.nick} src={m?.avatar ?? pop.avatar} size={84} />
        {m && <i className={`sh-dot ${m.online ? 'sh-dot--on' : ''}`} title={m.online ? 'В сети' : 'Не в сети'} />}
      </div>
      <button type="button" className="icon-btn mp__close" aria-label="Закрыть" onClick={onClose}><X size={16} /></button>
      <div className="mp__body">
        <p className="mp__nick" style={{ color: color ?? undefined }}>
          {pop.nick}
          {pop.userId === ownerId && <Crown size={16} className="mp__crown" aria-label="Владелец сервера" />}
        </p>
        <p className="mp__sub">@{pop.nick}{pop.userId === me.id ? ' · это вы' : ''}</p>
        {m?.timeoutUntil && (
          <p className="mp__warn"><Clock size={15} aria-hidden="true" /> Тайм-аут до {untilFmt.format(new Date(m.timeoutUntil))}</p>
        )}
        {!m && <p className="mp__warn"><ShieldAlert size={15} aria-hidden="true" /> Уже не участник этого сервера</p>}

        {m && (
          <div className="mp__dates">
            <div><h4>На сервере с</h4><p>{dateFmt.format(new Date(m.joinedAt))}</p></div>
            <div><h4>В SHADER с</h4><p>{dateFmt.format(new Date(m.since))}</p></div>
          </div>
        )}

        {m && (myRoles.length > 0 || can.roles) && (
          <section className="mp__roles">
            <h4>Роли</h4>
            <ul>
              {myRoles.map((r) => {
                const mine = can.roles && can.assignable.some((x) => x.id === r.id);
                return (
                  <li key={r.id} className="mp-role">
                    {mine ? (
                      <button type="button" className="mp-role__x" style={{ background: r.color ?? '#9aa3ad' }} disabled={pending} aria-label={`Снять роль ${r.name}`} title="Снять роль" onClick={() => setRole(r, false)}>
                        <X size={10} strokeWidth={3} />
                      </button>
                    ) : (
                      <i className="mp-dot" style={{ background: r.color ?? '#9aa3ad' }} />
                    )}
                    {r.name}
                  </li>
                );
              })}
              {can.roles && missing.length > 0 && <AddRole roles={missing} pending={pending} onPick={(r) => setRole(r, true)} />}
            </ul>
          </section>
        )}

        <div className="mp__btns">
          {pop.userId !== me.id && <AppLink href={`/shader/dm/${encodeURIComponent(pop.nick)}`} className="btn btn--accent btn--sm"><MessageCircle size={16} /> Написать</AppLink>}
          <AppLink href={`/u/${encodeURIComponent(pop.nick)}`} className="btn btn--ghost btn--sm"><UserRound size={16} /> Профиль</AppLink>
          {props.canMention && <button type="button" className="btn btn--ghost btn--sm" onClick={mention}><AtSign size={16} /> Упомянуть</button>}
        </div>

        {(can.timeout || can.kick || can.ban) && m && (
          <section className="mp__mod" aria-label="Модерация">
            <h4>Модерация</h4>
            {pop.confirm === 'ban' ? (
              <form
                className="mp__confirm"
                onSubmit={(e) => {
                  e.preventDefault();
                  const reason = String(new FormData(e.currentTarget).get('reason') ?? '');
                  run(() => shBan(serverId, pop.userId, reason), `${pop.nick} забанен`, true);
                }}
              >
                <p>Забанить <b>{pop.nick}</b>? Он не сможет вернуться, пока его не разбанят.</p>
                <input className="input" name="reason" maxLength={200} placeholder="Причина (видна в журнале)" autoFocus />
                <div className="mp__row">
                  <button type="submit" className="btn btn--danger btn--sm" disabled={pending}><Ban size={16} /> Забанить</button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => props.onOpen({ ...pop, confirm: undefined })}>Отмена</button>
                </div>
              </form>
            ) : pop.confirm === 'kick' ? (
              <div className="mp__confirm">
                <p>Выгнать <b>{pop.nick}</b> с сервера? Его роли снимутся; вернуться он сможет.</p>
                <div className="mp__row">
                  <button type="button" className="btn btn--danger btn--sm" disabled={pending} autoFocus onClick={() => run(() => shKick(serverId, pop.userId), `${pop.nick} выгнан`, true)}><DoorOpen size={16} /> Выгнать</button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => props.onOpen({ ...pop, confirm: undefined })}>Отмена</button>
                </div>
              </div>
            ) : (
              <div className="mp__row mp__row--wrap">
                {can.timeout && (m.timeoutUntil ? (
                  <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => timeout('off')}><TimerOff size={16} /> Снять тайм-аут</button>
                ) : (
                  <label className="mp__select">
                    <Timer size={16} aria-hidden="true" />
                    <select aria-label="Тайм-аут" disabled={pending} value="" onChange={(e) => e.target.value && timeout(e.target.value)}>
                      <option value="">Тайм-аут…</option>
                      {SPANS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  </label>
                ))}
                {can.kick && <button type="button" className="btn btn--ghost btn--sm mp-danger" onClick={() => props.onOpen({ ...pop, confirm: 'kick' })}><DoorOpen size={16} /> Выгнать</button>}
                {can.ban && <button type="button" className="btn btn--ghost btn--sm mp-danger" onClick={() => props.onOpen({ ...pop, confirm: 'ban' })}><Ban size={16} /> Забанить</button>}
              </div>
            )}
          </section>
        )}
        {note && <p className={note.ok ? 'mp-note' : 'mp-note mp-note--err'} role="status">{note.text}</p>}
      </div>
    </div>
  );
}

/** «+» в ролях: список ролей, которые можно выдать. */
function AddRole({ roles, pending, onPick }: { roles: ShRole[]; pending: boolean; onPick: (r: ShRole) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const list = roles.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <li className="mp-role mp-role--add">
      <button type="button" className="mp-role__plus" aria-label="Выдать роль" title="Выдать роль" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Plus size={14} /></button>
      {open && (
        <div className="mp-addrole" role="listbox" aria-label="Выдать роль">
          {roles.length > 6 && <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти роль" autoFocus />}
          {list.map((r) => (
            <button key={r.id} type="button" role="option" aria-selected={false} disabled={pending} onClick={() => { onPick(r); setOpen(false); }}>
              <i className="mp-dot" style={{ background: r.color ?? '#9aa3ad' }} /> {r.name}
            </button>
          ))}
          {list.length === 0 && <p className="sh-muted small">Нет таких ролей</p>}
        </div>
      )}
    </li>
  );
}
