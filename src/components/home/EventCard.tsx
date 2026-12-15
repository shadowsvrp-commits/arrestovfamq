import { CalendarClock, Clock } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import type { EventInfo } from '@/lib/types';
import { AttendButton } from './AttendButton';
import { Countdown } from './Countdown';

export function EventCard({ event }: { event: EventInfo | null }) {
  return (
    <section className="panel event" aria-labelledby="event-title">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <span className="eyebrow">
          <CalendarClock size={16} /> Ближайший сбор
        </span>
        {event ? (
          <>
            <h2 id="event-title" className="event__title">{event.title}</h2>
            <p className="event__when">
              <Clock size={16} /> {event.whenLabel} МСК
            </p>
            <Countdown to={event.startsAt} />
          </>
        ) : (
          <h2 id="event-title" className="event__title" style={{ color: 'var(--muted)' }}>Сбор не назначен</h2>
        )}
      </div>
      {event && (
        <div className="event__side">
          <AttendButton eventId={event.id} going={event.imGoing} open={event.open} />
          <p className="field__label">Будут · {event.attendees.length}</p>
          {event.attendees.length > 0 ? (
            <ul className="chips">
              {event.attendees.map((a) => (
                <li key={a.id} className="chip">
                  <Avatar nick={a.nick} role={a.role} src={a.avatar} frame={a.frame} />
                  {a.nick}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Пока никто не отметился.</p>
          )}
        </div>
      )}
    </section>
  );
}
