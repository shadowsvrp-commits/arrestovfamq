'use client';

import { Headphones, HeadphoneOff, Mic, MicOff, PhoneCall, PhoneOff } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { has, P } from '@/lib/shader/perms';
import { ChannelHeader, useServer } from './ServerApp';

/** Голосовой канал: кто внутри, кто говорит, кнопки подключения. */
export function VoiceRoom({ channelId }: { channelId: number }) {
  const s = useServer();
  const channel = s.channels.find((c) => c.id === channelId)!;
  const here = s.voice.filter((x) => x.channelId === channelId);
  const vs = s.voiceState;
  const inside = vs.channelId === channelId;
  const canConnect = has(channel.perms, P.CONNECT);
  return (
    <div className="sh-chan">
      <ChannelHeader channel={channel} />
      <div className="sh-voice">
        <div className="sh-voice__grid" data-count={Math.min(here.length, 6)}>
          {here.map((x) => (
            <div key={x.userId} className="sh-voice__tile" data-speaking={inside && vs.speaking.has(x.userId) ? '' : undefined}>
              <Avatar nick={x.nick} src={x.avatar} size={84} />
              <span className="sh-voice__nick" style={{ color: s.colorOf(x.userId) }}>
                {x.nick}
                {x.muted && <MicOff size={15} aria-label="Микрофон выключен" />}
              </span>
              {inside && x.userId !== s.me.id && !vs.connected.has(x.userId) && <span className="sh-muted sh-voice__wait">соединение…</span>}
            </div>
          ))}
          {here.length === 0 && (
            <div className="sh-voice__empty">
              <h2 className="sh-h2">Здесь пока никого</h2>
              <p className="sh-muted">Зайдите первым — остальные увидят вас в списке каналов.</p>
            </div>
          )}
        </div>
        <div className="sh-voice__bar">
          {inside ? (
            <>
              <button type="button" className="sh-vbtn" aria-pressed={vs.muted} onClick={s.toggleMute} disabled={!vs.canSpeak} title={vs.canSpeak ? '' : 'Нет права говорить или доступа к микрофону'}>
                {vs.muted ? <MicOff size={22} /> : <Mic size={22} />}
                <span>{vs.muted ? 'Микрофон выкл.' : 'Микрофон'}</span>
              </button>
              <button type="button" className="sh-vbtn" aria-pressed={vs.deafened} onClick={s.toggleDeafen}>
                {vs.deafened ? <HeadphoneOff size={22} /> : <Headphones size={22} />}
                <span>{vs.deafened ? 'Звук выкл.' : 'Звук'}</span>
              </button>
              <button type="button" className="sh-vbtn sh-vbtn--leave" onClick={s.leaveVoice}>
                <PhoneOff size={22} /> <span>Отключиться</span>
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--accent" disabled={!canConnect || vs.connecting} onClick={() => s.joinVoice(channelId)}>
              <PhoneCall size={18} /> {vs.connecting ? 'Подключение…' : canConnect ? 'Подключиться' : 'Нет права подключаться'}
            </button>
          )}
        </div>
        {vs.error && <p className="form-error" role="alert">{vs.error}</p>}
        <p className="sh-muted sh-voice__note">Звук идёт напрямую между участниками и не проходит через сервер SHADER. До 10 человек в канале.</p>
      </div>
    </div>
  );
}
