'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { shVoiceJoin, shVoiceLeave, shVoicePing, shVoiceSignal } from '@/app/actions/shader';

/**
 * Голос в SHADER: каждый участник канала соединён с каждым напрямую (WebRTC, до 10 человек).
 * Сайт только передаёт приглашения (offer/answer) через поток сервера; звук через него не идёт.
 * Новый участник сам звонит всем, кто уже в канале, — так не бывает встречных звонков.
 */
const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const PING_MS = 10_000;

/** Почему не взяли микрофон: лаунчер до 1.2 его не давал — тогда подсказываем обновиться. */
function micError(): string {
  const m = /ArrestovLauncher\/(\d+)\.(\d+)/.exec(navigator.userAgent);
  if (m && (Number(m[1]) < 1 || (Number(m[1]) === 1 && Number(m[2]) < 2))) {
    return 'Эта версия лаунчера не даёт доступ к микрофону — вы в канале, но вас не слышно. Обновите лаунчер: меню ⋮ → «Проверить обновления».';
  }
  if (m) return 'Микрофон недоступен — вы в канале, но вас не слышно. Проверьте, что он подключён и разрешён в настройках Windows (Конфиденциальность → Микрофон).';
  if (document.documentElement.dataset.app === 'phone') {
    return /iPhone|iPad|Macintosh/.test(navigator.userAgent)
      ? 'Нет доступа к микрофону — вы в канале, но вас не слышно. Разрешите микрофон: Настройки → Safari → Микрофон, затем откройте SHADER заново.'
      : 'Нет доступа к микрофону — вы в канале, но вас не слышно. Разрешите микрофон: удерживайте значок SHADER → «О приложении» → «Разрешения».';
  }
  return 'Нет доступа к микрофону — вы в канале, но вас не слышно. Разрешите микрофон в браузере.';
}

export type Signal = { id: number; channelId: number; from: number; kind: string; payload: string };
export type VoiceState = {
  channelId: number | null;
  connecting: boolean;
  muted: boolean;
  deafened: boolean;
  canSpeak: boolean;
  error: string;
  /** userId → говорит сейчас (включая вас) */
  speaking: Set<number>;
  /** userId → соединение установлено */
  connected: Set<number>;
};

type Peer = { pc: RTCPeerConnection; audio: HTMLAudioElement; meter?: () => number };

/** Ждём сбора адресов (до 2,5 с), чтобы отправить одно приглашение без отдельных ICE-сообщений. */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(done, 2500);
    function done() {
      clearTimeout(t);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    }
    function check() {
      if (pc.iceGatheringState === 'complete') done();
    }
    pc.addEventListener('icegatheringstatechange', check);
  });
}

export function useVoice(meId: number, presence: { channelId: number; userId: number }[]) {
  const [state, setState] = useState<VoiceState>({
    channelId: null, connecting: false, muted: false, deafened: false, canSpeak: true, error: '',
    speaking: new Set(), connected: new Set(),
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const local = useRef<MediaStream | null>(null);
  const peers = useRef(new Map<number, Peer>());
  const audioCtx = useRef<AudioContext | null>(null);
  const localMeter = useRef<(() => number) | null>(null);
  const ping = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const meterLoop = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const chan = useRef<number | null>(null);

  const patch = (p: Partial<VoiceState>) => setState((s) => ({ ...s, ...p }));

  const meterFor = (stream: MediaStream): (() => number) | undefined => {
    try {
      audioCtx.current ??= new AudioContext();
      const src = audioCtx.current.createMediaStreamSource(stream);
      const an = audioCtx.current.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      return () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        return Math.sqrt(sum / buf.length);
      };
    } catch {
      return undefined;
    }
  };

  const dropPeer = (userId: number) => {
    const p = peers.current.get(userId);
    if (!p) return;
    peers.current.delete(userId);
    try { p.pc.close(); } catch {}
    p.audio.srcObject = null;
    p.audio.remove();
    setState((s) => {
      const c = new Set(s.connected);
      c.delete(userId);
      return { ...s, connected: c };
    });
  };

  const makePeer = (userId: number): Peer => {
    dropPeer(userId);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.muted = stateRef.current.deafened;
    audio.dataset.voicePeer = String(userId);
    document.body.appendChild(audio);
    const peer: Peer = { pc, audio };
    local.current?.getTracks().forEach((t) => pc.addTrack(t, local.current!));
    if (!local.current) pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      audio.srcObject = stream;
      void audio.play().catch(() => {});
      peer.meter = meterFor(stream);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      setState((s) => {
        const c = new Set(s.connected);
        if (st === 'connected') c.add(userId);
        else c.delete(userId);
        return { ...s, connected: c };
      });
      if (st === 'failed') dropPeer(userId);
    };
    peers.current.set(userId, peer);
    return peer;
  };

  const call = async (userId: number) => {
    const ch = chan.current;
    if (!ch) return;
    const { pc } = makePeer(userId);
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    if (chan.current !== ch) return;
    await shVoiceSignal(ch, userId, 'offer', JSON.stringify(pc.localDescription));
  };

  /** Сигнал из потока сервера. */
  const onSignal = useCallback(async (s: Signal) => {
    const ch = chan.current;
    if (!ch || s.channelId !== ch || s.from === meId) return;
    try {
      if (s.kind === 'offer') {
        const { pc } = makePeer(s.from);
        await pc.setRemoteDescription(JSON.parse(s.payload));
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        if (chan.current === ch) await shVoiceSignal(ch, s.from, 'answer', JSON.stringify(pc.localDescription));
      } else if (s.kind === 'answer') {
        const p = peers.current.get(s.from);
        if (p && p.pc.signalingState === 'have-local-offer') await p.pc.setRemoteDescription(JSON.parse(s.payload));
      } else if (s.kind === 'bye') {
        dropPeer(s.from);
      }
    } catch {
      dropPeer(s.from);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId]);

  const stopAll = () => {
    clearInterval(ping.current);
    clearInterval(meterLoop.current);
    for (const id of [...peers.current.keys()]) dropPeer(id);
    local.current?.getTracks().forEach((t) => t.stop());
    local.current = null;
    localMeter.current = null;
    chan.current = null;
  };

  const leave = useCallback(async () => {
    const ch = chan.current;
    const ids = [...peers.current.keys()];
    stopAll();
    patch({ channelId: null, connecting: false, speaking: new Set(), connected: new Set() });
    if (ch) {
      await Promise.all(ids.map((id) => shVoiceSignal(ch, id, 'bye', '{}').catch(() => false)));
      await shVoiceLeave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const join = useCallback(async (channelId: number) => {
    if (chan.current === channelId) return;
    if (chan.current) await leave();
    patch({ connecting: true, error: '' });
    const r = await shVoiceJoin(channelId);
    if (!r.ok) {
      patch({ connecting: false, error: r.error });
      return;
    }
    if (r.canSpeak) {
      try {
        local.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const muted = stateRef.current.muted;
        local.current.getAudioTracks().forEach((t) => (t.enabled = !muted));
        localMeter.current = meterFor(local.current) ?? null;
      } catch {
        local.current = null;
        patch({ error: micError() });
      }
    }
    chan.current = channelId;
    patch({ channelId, connecting: false, canSpeak: r.canSpeak && !!local.current });
    void audioCtx.current?.resume();
    for (const id of r.peers) void call(id).catch(() => dropPeer(id));
    ping.current = setInterval(async () => {
      const ch = chan.current;
      if (!ch) return;
      const alive = await shVoicePing(ch, stateRef.current.muted || !local.current).catch(() => true);
      if (!alive) {
        await leave();
        patch({ error: 'Вы отключены от голосового канала' });
      }
    }, PING_MS);
    meterLoop.current = setInterval(() => {
      const sp = new Set<number>();
      if (localMeter.current && !stateRef.current.muted && localMeter.current() > 6) sp.add(meId);
      for (const [id, p] of peers.current) if (p.meter && p.meter() > 6) sp.add(id);
      setState((s) => (sameSet(s.speaking, sp) ? s : { ...s, speaking: sp }));
    }, 160);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId, leave]);

  const toggleMute = useCallback(() => {
    const muted = !stateRef.current.muted;
    local.current?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    patch({ muted });
    const ch = chan.current;
    if (ch) void shVoicePing(ch, muted || !local.current);
  }, []);

  const toggleDeafen = useCallback(() => {
    const deafened = !stateRef.current.deafened;
    for (const p of peers.current.values()) p.audio.muted = deafened;
    // выключили звук — выключаем и микрофон, как в Discord
    if (deafened && !stateRef.current.muted) {
      local.current?.getAudioTracks().forEach((t) => (t.enabled = false));
      patch({ deafened, muted: true });
      const ch = chan.current;
      if (ch) void shVoicePing(ch, true);
    } else patch({ deafened });
  }, []);

  // кто ушёл из канала (по присутствию) — закрываем соединение
  useEffect(() => {
    const ch = chan.current;
    if (!ch) return;
    const here = new Set(presence.filter((p) => p.channelId === ch).map((p) => p.userId));
    for (const id of [...peers.current.keys()]) if (!here.has(id)) dropPeer(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presence]);

  // ушли со страницы сервера — выходим из голосового
  useEffect(() => () => {
    if (chan.current) {
      stopAll();
      void shVoiceLeave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { state, join, leave, toggleMute, toggleDeafen, onSignal };
}

function sameSet(a: Set<number>, b: Set<number>) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}
