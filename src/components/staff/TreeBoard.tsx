'use client';

import { Check, GripVertical, Network, Pencil, Plus, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { deleteNode, moveNode, saveNode } from '@/app/actions/tree';
import { Avatar } from '@/components/Avatar';
import { RolePill } from '@/components/RolePill';
import { ROLE_LABEL, ROLES, type Role } from '@/lib/roles';
import type { TreeNode } from '@/lib/types';
import { keepValues } from '@/lib/form-client';

type Where = 'before' | 'after' | 'inside' | 'root';
type Drop = { targetId: number | null; where: Where };
type Account = { id: number; nick: string; role: Role };
type Dialog = { key: number; node: TreeNode | null; parentId: number | null };

const HORIZONTAL = '(min-width: 900px)';

function flatten(nodes: TreeNode[], depth = 0, out: { node: TreeNode; depth: number }[] = []) {
  for (const n of nodes) {
    out.push({ node: n, depth });
    flatten(n.children, depth + 1, out);
  }
  return out;
}

function branchIds(node: TreeNode, out = new Set<number>()) {
  out.add(node.id);
  node.children.forEach((c) => branchIds(c, out));
  return out;
}

export function TreeBoard({ tree, editable, accounts }: { tree: TreeNode[]; editable: boolean; accounts: Account[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [drag, setDrag] = useState<{ id: number; nick: string; x: number; y: number } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [busy, start] = useTransition();
  const wrap = useRef<HTMLElement>(null);
  const blocked = useRef<Set<number>>(new Set());

  const flat = useMemo(() => flatten(tree), [tree]);
  const total = flat.length;

  function grab(e: React.PointerEvent, node: TreeNode) {
    if (e.button !== 0 || busy) return;
    e.preventDefault();
    blocked.current = branchIds(node);
    setError('');
    setDrag({ id: node.id, nick: node.nick, x: e.clientX, y: e.clientY });
  }

  const dragId = drag?.id ?? null;
  useEffect(() => {
    if (dragId === null) return;
    const horizontal = window.matchMedia(HORIZONTAL).matches;
    document.body.classList.add('is-dragging');

    const find = (x: number, y: number): Drop | null => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      if (el?.closest('[data-drop-root]')) return { targetId: null, where: 'root' };
      const card = el?.closest<HTMLElement>('[data-node-id]');
      if (!card) return null;
      const id = Number(card.dataset.nodeId);
      if (blocked.current.has(id)) return null;
      const r = card.getBoundingClientRect();
      const t = horizontal ? (x - r.left) / r.width : (y - r.top) / r.height;
      return { targetId: id, where: t < 0.28 ? 'before' : t > 0.72 ? 'after' : 'inside' };
    };
    const scroll = (x: number, y: number) => {
      const box = wrap.current?.getBoundingClientRect();
      if (wrap.current && box) {
        if (x < box.left + 48) wrap.current.scrollLeft -= 14;
        else if (x > box.right - 48) wrap.current.scrollLeft += 14;
      }
      if (y < 90) window.scrollBy(0, -14);
      else if (y > window.innerHeight - 90) window.scrollBy(0, 14);
    };
    const move = (e: PointerEvent) => {
      setDrag((d) => d && { ...d, x: e.clientX, y: e.clientY });
      setDrop(find(e.clientX, e.clientY));
      scroll(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      const target = find(e.clientX, e.clientY);
      setDrag(null);
      setDrop(null);
      if (!target) return;
      start(async () => {
        const res = await moveNode(dragId, target.targetId, target.where);
        if (res.ok) router.refresh();
        else setError(res.error);
      });
    };
    const cancel = () => {
      setDrag(null);
      setDrop(null);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && cancel();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    return () => {
      document.body.classList.remove('is-dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
    };
  }, [dragId, router]);

  const open = (node: TreeNode | null, parentId: number | null) => setDialog({ key: Date.now(), node, parentId });

  const ctx: BranchCtx = { edit, drop, dragId, grab, open };

  return (
    <>
      <div className="page-head">
        <h1 className="h-page">Состав</h1>
        <div className="staff-head">
          <span className="muted" style={{ fontWeight: 800 }}>В древе: {total}</span>
          {editable && (
            <button type="button" className={`btn btn--sm ${edit ? 'btn--accent' : 'btn--outline'}`} onClick={() => setEdit((v) => !v)} aria-pressed={edit}>
              {edit ? <Check size={16} /> : <Pencil size={16} />} {edit ? 'Готово' : 'Редактировать'}
            </button>
          )}
        </div>
      </div>

      {edit && (
        <div className="panel panel--pad tree-tools">
          <p className="small muted">
            Тяните карточку за <GripVertical size={14} aria-hidden="true" style={{ verticalAlign: -2 }} />: на середину другой — подчинить ему,
            к краю — поставить рядом. Карандаш — изменить, плюс — добавить подчинённого.
          </p>
          <div className="tree-tools__row">
            <button type="button" className="btn btn--accent btn--sm" onClick={() => open(null, null)}>
              <Plus size={16} /> Добавить в верхний ряд
            </button>
            {drag && (
              <div className="tree-root-drop" data-drop-root data-active={drop?.where === 'root' || undefined}>
                Сюда — в верхний ряд
              </div>
            )}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
      )}

      {tree.length === 0 ? (
        <div className="panel empty">
          <Network size={32} aria-hidden="true" />
          <p style={{ fontWeight: 800 }}>Древо пока пустое.</p>
        </div>
      ) : (
        <section ref={wrap} className={`panel tree-wrap${edit ? ' tree-wrap--edit' : ''}`} aria-label="Древо состава" aria-busy={busy}>
          <ul className="tree">
            {tree.map((n) => (
              <Branch key={n.id} node={n} depth={0} ctx={ctx} />
            ))}
          </ul>
        </section>
      )}

      {drag && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {drag.nick}
        </div>
      )}

      {dialog && (
        <NodeDialog
          key={dialog.key}
          node={dialog.node}
          parentId={dialog.parentId}
          flat={flat}
          accounts={accounts}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

type BranchCtx = {
  edit: boolean;
  drop: Drop | null;
  dragId: number | null;
  grab: (e: React.PointerEvent, node: TreeNode) => void;
  open: (node: TreeNode | null, parentId: number | null) => void;
};

function Branch({ node, depth, ctx }: { node: TreeNode; depth: number; ctx: BranchCtx }) {
  const dropHere = ctx.drop && ctx.drop.targetId === node.id ? ctx.drop.where : undefined;
  const size = depth === 0 ? 96 : depth === 1 ? 76 : 64;
  return (
    <li data-role={node.role}>
      <div
        className={`node${depth === 0 ? ' node--root' : ''}`}
        data-node-id={node.id}
        data-drop={dropHere}
        data-dragging={ctx.dragId === node.id || undefined}
        data-frame={node.frame}
      >
        {ctx.edit && (
          <button type="button" className="node__grip" aria-label={`Перетащить ${node.nick}`} onPointerDown={(e) => ctx.grab(e, node)}>
            <GripVertical size={18} />
          </button>
        )}
        <span className="node__portrait">
          <Avatar nick={node.nick} role={node.role} src={node.avatar} frame={node.frame} size={size} />
        </span>
        <div className="node__plate">
          {node.userId && !ctx.edit ? (
            <Link href={`/u/${encodeURIComponent(node.nick)}`} className="node__name">{node.nick}</Link>
          ) : (
            <p className="node__name">{node.nick}</p>
          )}
          {node.title && <p className="node__title">{node.title}</p>}
          <div className="node__meta">
            <RolePill role={node.role} />
            {node.level !== null && <span className="node__lvl">ур. {node.level}</span>}
          </div>
          {node.note && <p className="node__note">{node.note}</p>}
        </div>
        {ctx.edit && (
          <div className="node__tools">
            <button type="button" className="icon-btn" aria-label={`Изменить ${node.nick}`} onClick={() => ctx.open(node, node.parentId)}>
              <Pencil size={16} />
            </button>
            <button type="button" className="icon-btn" aria-label={`Добавить подчинённого ${node.nick}`} onClick={() => ctx.open(null, node.id)}>
              <Plus size={16} />
            </button>
          </div>
        )}
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((c) => (
            <Branch key={c.id} node={c} depth={depth + 1} ctx={ctx} />
          ))}
        </ul>
      )}
    </li>
  );
}

function NodeDialog({
  node, parentId, flat, accounts, onClose, onSaved,
}: {
  node: TreeNode | null;
  parentId: number | null;
  flat: { node: TreeNode; depth: number }[];
  accounts: Account[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(saveNode, undefined);
  const [userId, setUserId] = useState(node?.userId ? String(node.userId) : '');
  const [nick, setNick] = useState(node?.nick ?? '');
  const [role, setRole] = useState<Role>(node?.role ?? 'arrestov');
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');
  const banned = useMemo(() => {
    if (!node) return new Set<number>();
    const hit = flat.find((f) => f.node.id === node.id);
    return hit ? branchIds(hit.node) : new Set<number>();
  }, [flat, node]);

  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (state?.ok) onSaved();
  }, [state, onSaved]);

  function pickAccount(id: string) {
    const prev = accounts.find((a) => String(a.id) === userId);
    const next = accounts.find((a) => String(a.id) === id);
    setUserId(id);
    if (next && (!nick || nick === prev?.nick)) {
      setNick(next.nick);
      if (!node) setRole(next.role);
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-label={node ? `Изменить ${node.nick}` : 'Добавить в древо'} onClose={onClose}>
      <div className="dialog__head">
        <h2 className="h-card">{node ? 'Изменить' : 'Добавить в древо'}</h2>
        <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => ref.current?.close()}>
          <X size={18} />
        </button>
      </div>
      <form onSubmit={keepValues(action)} className="dialog__body">
        {node && <input type="hidden" name="id" value={node.id} />}
        <label className="field">
          <span className="field__label">Аккаунт на сайте</span>
          <select className="select" name="user" value={userId} onChange={(e) => pickAccount(e.target.value)}>
            <option value="">— без аккаунта —</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.nick}</option>
            ))}
          </select>
          <span className="small muted">С аккаунтом в древе видно фото и уровень из профиля.</span>
        </label>
        <div className="row-2">
          <label className="field">
            <span className="field__label">Ник</span>
            <input className="input" name="nick" required maxLength={32} value={nick} onChange={(e) => setNick(e.target.value)} />
          </label>
          <label className="field">
            <span className="field__label">Роль</span>
            <select className="select" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABEL[r]}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field__label">Должность</span>
          <input className="input" name="title" maxLength={40} defaultValue={node?.title ?? ''} placeholder="Глава семьи, отвечает за набор…" />
        </label>
        <label className="field">
          <span className="field__label">Чем занимается</span>
          <textarea className="textarea" name="note" maxLength={160} rows={2} defaultValue={node?.note ?? ''} placeholder="Ведёт стажёров, проводит сборы" />
        </label>
        <label className="field">
          <span className="field__label">Руководитель</span>
          <select className="select" name="parent" defaultValue={parentId === null ? '' : String(parentId)}>
            <option value="">— верхний ряд —</option>
            {flat
              .filter((f) => !banned.has(f.node.id))
              .map((f) => (
                <option key={f.node.id} value={f.node.id}>
                  {'· '.repeat(f.depth)}{f.node.nick} ({ROLE_LABEL[f.node.role]})
                </option>
              ))}
          </select>
        </label>
        <p className="form-error" role="alert">{state?.error ?? err}</p>
        <div className="dialog__actions">
          <button type="submit" className="btn btn--accent" disabled={pending || busy}>
            <Check size={18} /> {pending ? 'Сохраняю…' : 'Сохранить'}
          </button>
          {node && (
            <button
              type="button"
              className="btn btn--danger"
              disabled={pending || busy}
              onClick={() => {
                if (!confirm(`Убрать ${node.nick} из древа? Подчинённые перейдут к его руководителю.`)) return;
                start(async () => {
                  const res = await deleteNode(node.id);
                  if (res.ok) onSaved();
                  else setErr(res.error);
                });
              }}
            >
              <Trash2 size={18} /> Убрать
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
