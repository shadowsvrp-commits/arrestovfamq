import { Network } from 'lucide-react';
import type { Metadata } from 'next';
import { Avatar } from '@/components/Avatar';
import { RolePill } from '@/components/RolePill';
import { requireMember } from '@/lib/guard';
import { getTree } from '@/lib/queries';
import type { TreeNode } from '@/lib/types';

export const metadata: Metadata = { title: 'Состав' };

function count(nodes: TreeNode[]): number {
  return nodes.reduce((n, x) => n + 1 + count(x.children), 0);
}

function Branch({ node, depth }: { node: TreeNode; depth: number }) {
  return (
    <li data-role={node.role}>
      <div className={`node ${depth === 0 ? 'node--root' : ''}`}>
        <Avatar nick={node.nick} role={node.role} size={depth === 0 ? undefined : depth === 1 ? 52 : 44} />
        <div style={{ minWidth: 0 }}>
          <p className="node__name">{node.nick}</p>
          <div className="node__meta">
            <RolePill role={node.role} />
            {node.level !== null && <span className="node__lvl">ур. {node.level}</span>}
          </div>
        </div>
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((c) => (
            <Branch key={c.id} node={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default async function StaffPage() {
  await requireMember('/staff');
  const tree = await getTree();
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Состав</h1>
        <span className="muted" style={{ fontWeight: 800 }}>В древе: {count(tree)}</span>
      </div>
      {tree.length === 0 ? (
        <div className="panel empty">
          <Network size={32} aria-hidden="true" />
          <p style={{ fontWeight: 800 }}>Древо пока пустое.</p>
        </div>
      ) : (
        <section className="panel tree-wrap" aria-label="Древо состава">
          <ul className="tree">
            {tree.map((n) => (
              <Branch key={n.id} node={n} depth={0} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
