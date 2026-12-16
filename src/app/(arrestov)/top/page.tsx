import { BadgeCheck, Clapperboard, Files, Flag, Lock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import { RolePill } from '@/components/RolePill';
import { caseNo } from '@/lib/format';
import { requireMember } from '@/lib/guard';
import { getCurrentEvent, getLeaderboard, getStats } from '@/lib/queries';
import { XP, XP_PER_LEVEL, levelInfo } from '@/lib/xp';
import { Segments } from '@/components/Segments';

const SEG = 5;

export const metadata: Metadata = { title: 'Топ' };

export default async function TopPage() {
  const me = await requireMember('/top');
  const [stats, board, event] = await Promise.all([getStats(me.id), getLeaderboard(), getCurrentEvent(me.id)]);
  const lv = levelInfo(stats.xp);

  const badges = [
    { label: 'Первое дело', got: stats.arrests >= 1, Icon: BadgeCheck, hint: '1 арест' },
    { label: '10 дел', got: stats.arrests >= 10, Icon: Files, hint: `${Math.min(stats.arrests, 10)} / 10` },
    { label: 'Клипмейкер', got: stats.videos >= 1, Icon: Clapperboard, hint: '1 ролик' },
    { label: 'В строю', got: !!event?.open && !!event.imGoing, Icon: Flag, hint: 'Идёт на сбор' },
  ];

  return (
    <div className="page">
      <h1 className="h-page">Топ</h1>

      <section className="panel idcard" aria-label="Удостоверение" data-role={me.role}>
        <div className="idcard__band">
          <span>Arrestov famq · удостоверение</span>
          <span className="mono">№ {caseNo(me.id)}</span>
        </div>
        <div className="idcard__body">
          <div className="idcard__photo" aria-hidden="true" data-frame={me.frame}>
            {me.avatar ? <img src={me.avatar} alt="" /> : me.nick.slice(0, 1).toUpperCase()}
            <span className="idcard__lvl">{lv.level}<small>LVL</small></span>
          </div>
          <div className="idcard__who">
            <p className="idcard__nick">{me.nick}</p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
              <RolePill role={me.role} />
              <span style={{ fontWeight: 800 }}>Уровень {lv.level}</span>
            </div>
          </div>
          <div className="idcard__rest">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontWeight: 800 }}>
                <span className="mono">{stats.xp} XP</span>
                <span className="muted small">до {lv.level + 1} уровня — {lv.toNext} XP</span>
              </div>
              {/* Одно деление — 5 XP: сбор = 1, арест = 2, видео = 3 */}
              <Segments value={Math.floor(lv.inLevel / SEG)} total={XP_PER_LEVEL / SEG} label="Прогресс уровня" />
            </div>
            <div className="stats">
              <div className="stat"><b>{stats.arrests}</b><span>Дела</span></div>
              <div className="stat"><b>{stats.videos}</b><span>Ролики</span></div>
              <div className="stat"><b>{stats.events}</b><span>Сборы</span></div>
            </div>
            <ul className="badges" aria-label="Значки">
              {badges.map(({ label, got, Icon, hint }) => (
                <li key={label} className="badge" data-locked={!got}>
                  <span className="badge__icon">{got ? <Icon size={18} /> : <Lock size={16} />}</span>
                  <span>
                    {label}
                    <span className="small muted" style={{ display: 'block', fontWeight: 600 }}>{got ? 'Получен' : hint}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <div className="rules" aria-label="Как получить XP">
        <span>Арест <b>+{XP.arrest}</b></span>
        <span>Видео <b>+{XP.video}</b></span>
        <span>Сбор <b>+{XP.event}</b></span>
        <span>Уровень каждые <b>{XP_PER_LEVEL} XP</b></span>
      </div>

      <section className="page" style={{ gap: 12 }} aria-labelledby="board-title">
        <h2 id="board-title" className="h-sec">Рейтинг семьи</h2>
        <ol className="board">
          {board.map((r, i) => (
            <li key={r.id} className="board__row" data-me={r.id === me.id} data-place={i + 1}>
              <span className="board__place mono">{i + 1}</span>
              <Avatar nick={r.nick} role={r.role} src={r.avatar} frame={r.frame} />
              <div style={{ minWidth: 0 }}>
                <p className="board__nick"><Link href={`/u/${r.nick}`} prefetch={false}>{r.nick}</Link></p>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 3, flexWrap: 'wrap' }}>
                  <RolePill role={r.role} />
                  <span className="small muted" style={{ fontWeight: 700 }}>дел: {r.arrests}</span>
                </div>
              </div>
              <span className="board__xp mono">
                {r.xp} XP<small>ур. {r.level}</small>
                <Segments size="sm" value={Math.floor((r.xp % XP_PER_LEVEL) / SEG)} total={XP_PER_LEVEL / SEG} label={`Прогресс уровня ${r.nick}`} />
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
