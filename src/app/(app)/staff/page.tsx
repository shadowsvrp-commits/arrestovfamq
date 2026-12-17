import type { Metadata } from 'next';
import { AdminList } from '@/components/staff/AdminList';
import { TreeBoard } from '@/components/staff/TreeBoard';
import { requireMember } from '@/lib/guard';
import { getAccountChoices, getAdmins, getTree } from '@/lib/queries';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Состав' };

export default async function StaffPage() {
  const me = await requireMember('/staff');
  const editable = can(me.staffLevel, 'tree');
  const [tree, accounts, admins] = await Promise.all([getTree(), editable ? getAccountChoices() : Promise.resolve([]), getAdmins()]);
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Состав</h1>
      </div>
      <AdminList admins={admins} />
      <TreeBoard tree={tree} editable={editable} accounts={accounts} />
    </div>
  );
}
