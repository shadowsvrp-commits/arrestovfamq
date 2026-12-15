export type Platform = 'youtube' | 'tiktok';
export type VideoKind = 'short' | 'video';

export type ParsedVideo = {
  platform: Platform;
  kind: VideoKind;
  externalId: string | null;
  url: string;
};

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const TT_ID = /^\d{8,25}$/;

/** Разбирает ссылку YouTube/TikTok. Всё остальное — null. */
export function parseVideoUrl(raw: string): ParsedVideo | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    const id = parts[0] ?? '';
    return YT_ID.test(id) ? yt(id, 'video') : null;
  }
  if (host === 'youtube.com') {
    if (parts[0] === 'watch') {
      const id = u.searchParams.get('v') ?? '';
      return YT_ID.test(id) ? yt(id, 'video') : null;
    }
    if (parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed') {
      const id = parts[1] ?? '';
      if (!YT_ID.test(id)) return null;
      return yt(id, parts[0] === 'shorts' ? 'short' : 'video');
    }
    return null;
  }
  if (host === 'tiktok.com') {
    // https://www.tiktok.com/@user/video/1234567890
    const [user, type, id] = parts;
    if (user?.startsWith('@') && /^@[\w.-]{1,40}$/.test(user) && type === 'video' && id && TT_ID.test(id)) {
      return { platform: 'tiktok', kind: 'short', externalId: id, url: `https://www.tiktok.com/${user}/video/${id}` };
    }
    // https://www.tiktok.com/t/ZT8abc/
    if (parts[0] === 't' && parts[1] && /^[A-Za-z0-9]{4,20}$/.test(parts[1])) {
      return { platform: 'tiktok', kind: 'short', externalId: null, url: `https://www.tiktok.com/t/${parts[1]}/` };
    }
    return null;
  }
  if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    const code = parts[0] ?? '';
    return /^[A-Za-z0-9]{4,20}$/.test(code)
      ? { platform: 'tiktok', kind: 'short', externalId: null, url: `https://${host}/${code}/` }
      : null;
  }
  return null;
}

function yt(id: string, kind: VideoKind): ParsedVideo {
  const url = kind === 'short' ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`;
  return { platform: 'youtube', kind, externalId: id, url };
}

/** Адрес встроенного плеера собирается только из проверенного ID. */
export function embedUrl(platform: Platform, externalId: string | null): string | null {
  if (!externalId) return null;
  if (platform === 'youtube' && YT_ID.test(externalId)) {
    return `https://www.youtube-nocookie.com/embed/${externalId}?autoplay=1&playsinline=1&rel=0`;
  }
  if (platform === 'tiktok' && TT_ID.test(externalId)) {
    return `https://www.tiktok.com/player/v1/${externalId}?autoplay=1&loop=1&rel=0`;
  }
  return null;
}

export function thumbUrl(platform: Platform, externalId: string | null): string | null {
  if (platform === 'youtube' && externalId && YT_ID.test(externalId)) {
    return `https://i.ytimg.com/vi/${externalId}/hqdefault.jpg`;
  }
  return null;
}
