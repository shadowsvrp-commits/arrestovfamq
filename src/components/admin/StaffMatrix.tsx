import { Check, Minus } from 'lucide-react';
import { PERM, STAFF_LABEL, STAFF_LEVELS, type Perm } from '@/lib/staff';

const ROWS: { perm: Perm; label: string }[] = [
  { perm: 'panel', label: 'Админка, список аккаунтов' },
  { perm: 'deleteContent', label: 'Удалять документы' },
  { perm: 'ban', label: 'Блокировать аккаунты и почты' },
  { perm: 'familyRoles', label: 'Роли в семье (3 — до Senior, 4 — до Curator, 5+ — все)' },
  { perm: 'tree', label: 'Редактировать «Состав»' },
  { perm: 'resetPassword', label: 'Сбрасывать пароли' },
  { perm: 'laws', label: 'Загружать законы' },
  { perm: 'staffAssign', label: 'Назначать админов ниже себя' },
  { perm: 'settings', label: 'Настройки: лаунчер, почта' },
];

/** Таблица «кто что может». Тот же список прав проверяется на сервере (lib/staff.ts). */
export function StaffMatrix({ myLevel }: { myLevel: number }) {
  return (
    <details className="panel panel--pad admin-sec staff-matrix">
      <summary className="h-card">Уровни админки и права</summary>
      <div className="matrix-wrap">
        <table className="matrix">
          <thead>
            <tr>
              <th scope="col">Право</th>
              {[...STAFF_LEVELS].reverse().map((l) => (
                <th key={l} scope="col" aria-current={l === myLevel || undefined} title={STAFF_LABEL[l]}>
                  <span className="matrix__lvl">{l}</span>
                  <span className="matrix__name">{STAFF_LABEL[l]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.perm}>
                <th scope="row">{r.label}</th>
                {[...STAFF_LEVELS].reverse().map((l) => (
                  <td key={l} data-on={l >= PERM[r.perm] || undefined}>
                    {l >= PERM[r.perm] ? <Check size={16} aria-label="да" /> : <Minus size={16} aria-label="нет" />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted">
        Действовать можно только над аккаунтами с уровнем ниже своего.
      </p>
    </details>
  );
}
