'use client';

import { Check, Plus, Trash2 } from 'lucide-react';
import { useActionState, useEffect, useMemo, useRef, useTransition } from 'react';
import { addNode, deleteNode, updateNode } from '@/app/actions/admin';
import type { FlatNode } from '@/lib/queries';
import { ROLE_LABEL, TREE_ROLES } from '@/lib/roles';

const label = (n: FlatNode) => `${ROLE_LABEL[n.role]} · ${n.nick}`;

/** id всех подчинённых узла (чтобы не предлагать их в «кому подчиняется»). */
function descendants(nodes: FlatNode[], id: number): Set<number> {
  const out = new Set<number>();
  const walk = (pid: number) => {
    for (const n of nodes) {
      if (n.parentId === pid && !out.has(n.id)) {
        out.add(n.id);
        walk(n.id);
      }
    }
  };
  walk(id);
  return out;
}

export function TreeEditor({ nodes }: { nodes: FlatNode[] }) {
  return (
    <section className="panel panel--pad admin-sec" aria-labelledby="tree-title">
      <h2 id="tree-title" className="h-card">Древо состава</h2>
      <AddNode nodes={nodes} />
      <ul className="list">
        {nodes.map((n) => (
          <NodeRow key={n.id} node={n} nodes={nodes} />
        ))}
        {nodes.length === 0 && <li className="muted">Пока пусто. Начните с Boss.</li>}
      </ul>
    </section>
  );
}

function RoleSelect({ value }: { value?: string }) {
  return (
    <select className="select" name="role" defaultValue={value ?? 'senior'} aria-label="Роль">
      {TREE_ROLES.map((r) => (
        <option key={r} value={r}>{ROLE_LABEL[r]}</option>
      ))}
    </select>
  );
}

function AddNode({ nodes }: { nodes: FlatNode[] }) {
  const [state, action, pending] = useActionState(addNode, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 14, borderBottom: '1px solid var(--line)' }}>
      <div className="form-row">
        <label className="field">
          <span className="field__label">Ник</span>
          <input className="input" name="nick" required maxLength={32} autoComplete="off" />
        </label>
        <label className="field">
          <span className="field__label">Роль</span>
          <RoleSelect value={nodes.length === 0 ? 'boss' : 'senior'} />
        </label>
        <label className="field">
          <span className="field__label">Кому подчиняется</span>
          <select className="select" name="parent" defaultValue={nodes.find((n) => n.parentId === null)?.id ?? ''}>
            <option value="">— никому (вершина)</option>
            {nodes.map((n) => (
              <option key={n.id} value={n.id}>{label(n)}</option>
            ))}
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button type="submit" className="btn btn--accent" disabled={pending}>
          <Plus size={18} /> Добавить
        </button>
        <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
      </div>
    </form>
  );
}

function NodeRow({ node, nodes }: { node: FlatNode; nodes: FlatNode[] }) {
  const [state, action, pending] = useActionState(updateNode, undefined);
  const [deleting, start] = useTransition();
  const banned = useMemo(() => descendants(nodes, node.id), [nodes, node.id]);
  return (
    <li>
      <form action={action} className="node-edit">
        <input type="hidden" name="id" value={node.id} />
        <input className="input" name="nick" defaultValue={node.nick} required maxLength={32} aria-label="Ник" />
        <RoleSelect value={node.role} />
        <select className="select" name="parent" defaultValue={node.parentId ?? ''} aria-label="Кому подчиняется">
          <option value="">— никому (вершина)</option>
          {nodes
            .filter((n) => n.id !== node.id && !banned.has(n.id))
            .map((n) => (
              <option key={n.id} value={n.id}>{label(n)}</option>
            ))}
        </select>
        <div className="node-edit__btns">
          <button type="submit" className="icon-btn" aria-label={`Сохранить ${node.nick}`} title="Сохранить" disabled={pending}>
            <Check size={18} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--danger"
            aria-label={`Удалить ${node.nick}`}
            title="Удалить"
            disabled={deleting}
            onClick={() => {
              if (!confirm(`Удалить ${node.nick} из древа? Подчинённые перейдут к вышестоящему.`)) return;
              start(async () => {
                const res = await deleteNode(node.id);
                if (!res.ok) alert(res.error);
              });
            }}
          >
            <Trash2 size={18} />
          </button>
        </div>
      </form>
      {(state?.error || state?.ok) && (
        <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error}</p>
      )}
    </li>
  );
}
