import { Compass, Gamepad2, MessageSquare, Users } from 'lucide-react';
import { Bat3D } from '../ui/brand';

const TEXT = {
  messages: { Icon: MessageSquare, title: 'Сообщения', v: '0.2', items: ['Личные и групповые чаты', 'Картинки, видео, файлы и голосовые', 'Ответы, реакции, закреплённые', 'Поиск по переписке'] },
  friends: { Icon: Users, title: 'Друзья', v: '0.2', items: ['Заявки по имени пользователя', 'Статус «в сети»', 'Блокировка', 'Быстрый переход в переписку'] },
  communities: { Icon: Compass, title: 'Сообщества', v: '0.3', items: ['Текстовые и голосовые каналы', 'Роли и права', 'Приглашения и модерация', 'Журнал действий'] },
  activity: { Icon: Gamepad2, title: 'Активность', v: '1.0', items: ['Игровая активность друзей', 'Мини-игры и викторины', 'Достижения и награды', 'События сообществ'] },
} as const;

export function Soon({ section }: { section: keyof typeof TEXT | string }) {
  const t = TEXT[section as keyof typeof TEXT] ?? TEXT.messages;
  return (
    <div className="soon">
      <Bat3D width={220} className="soon__mark" />
      <h1>
        <t.Icon size={26} aria-hidden="true" /> {t.title}
      </h1>
      <p className="muted">Раздел появится в версии {t.v}. Вот что в нём будет:</p>
      <ul className="soon__list">
        {t.items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}
