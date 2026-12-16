import type { Metadata } from 'next';
import { TreeBoard } from '@/components/staff/TreeBoard';
import { requireMember } from '@/lib/guard';
import { getAccountChoices, getTree } from '@/lib/queries';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Состав' };

export default async function StaffPage() {
  const me = await requireMember('/staff');
  const editable = can(me.staffLevel, 'tree');
  const [tree, accounts] = await Promise.all([getTree(), editable ? getAccountChoices() : Promise.resolve([])]);
  return (
    <div className="page">
      <TreeBoard tree={tree} editable={editable} accounts={accounts} />
    </div>
  );
}
