import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import type { StaffPerson } from '@/lib/queries';
import { STAFF_LABEL, STAFF_LEVELS } from '@/lib/staff';

/** Администрация SHADER: все уровни сверху вниз, под каждым — кто его занимает. */
export function AdminList({ admins }: { admins: StaffPerson[] }) {
  return (
    <section className="staff-sec" aria-labelledby="admins-title">
      <h2 className="staff-sec__title" id="admins-title">
        <ShieldCheck size={20} aria-hidden="true" /> Администрация
        <span className="staff-sec__count">{admins.length}</span>
      </h2>
      <ol className="admins">
        {STAFF_LEVELS.map((lvl) => {
          const people = admins.filter((a) => a.level === lvl);
          return (
            <li key={lvl} className="admins__lvl" data-level={lvl} data-empty={people.length ? undefined : ''}>
              <div className="admins__role">
                <span className="admins__name">{STAFF_LABEL[lvl]}</span>
                <span className="admins__n">{people.length || '—'}</span>
              </div>
              {people.length > 0 ? (
                <ul className="admins__people">
                  {people.map((p) => (
                    <li key={p.id}>
                      <Link href={`/u/${encodeURIComponent(p.nick)}`} className="admins__person">
                        <Avatar nick={p.nick} src={p.avatar} frame={p.frame} size={30} />
                        <span>{p.nick}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="admins__free small muted">Пока никого</p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
