import { sql, num } from '../db/db.js';
import type { Contact } from '../common/rules.js';
import { toContact } from '../common/rules.js';
import { config } from '../config.js';

export type UserRow = {
  id: number;
  username: string;
  display_name: string;
  email: string | null;
  email_verified_at: Date | null;
  phone: string | null;
  phone_verified_at: Date | null;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled_at: Date | null;
  disabled_at: Date | null;
  created_at: Date;
};

const fix = (r: (Omit<UserRow, 'id'> & { id: bigint }) | undefined): UserRow | null => (r ? { ...r, id: num(r.id) } : null);

export async function userById(id: number) {
  const [r] = await sql<(Omit<UserRow, 'id'> & { id: bigint })[]>`select * from users where id = ${id}`;
  return fix(r);
}

/** Найти по почте, телефону или имени пользователя — что человек ввёл в поле «логин». */
export async function findByLogin(login: string) {
  const s = login.trim();
  const c = toContact(s);
  if (c?.kind === 'email') return fix((await sql<(Omit<UserRow, 'id'> & { id: bigint })[]>`select * from users where email = ${c.value}`)[0]);
  if (c?.kind === 'phone') return fix((await sql<(Omit<UserRow, 'id'> & { id: bigint })[]>`select * from users where phone = ${c.value}`)[0]);
  if (!/^[A-Za-z0-9_.]{3,32}$/.test(s)) return null;
  return fix((await sql<(Omit<UserRow, 'id'> & { id: bigint })[]>`select * from users where username = ${s}`)[0]);
}

export async function findByContact(c: Contact) {
  const rows =
    c.kind === 'email'
      ? await sql<(Omit<UserRow, 'id'> & { id: bigint })[]>`select * from users where email = ${c.value}`
      : await sql<(Omit<UserRow, 'id'> & { id: bigint })[]>`select * from users where phone = ${c.value}`;
  return fix(rows[0]);
}

export const primaryContact = (u: Pick<UserRow, 'email' | 'phone'>): Contact | null =>
  u.email ? { kind: 'email', value: u.email } : u.phone ? { kind: 'phone', value: u.phone } : null;

export const mediaUrl = (key: string | null) =>
  !key ? null : config.s3 && config.S3_PUBLIC_URL ? `${config.S3_PUBLIC_URL.replace(/\/$/, '')}/${key}` : `${config.PUBLIC_URL.replace(/\/$/, '')}/media/${key}`;

export type Privacy = { hideLinks?: boolean; hideBadges?: boolean; hideActivity?: boolean; hideCommunities?: boolean; hideJoined?: boolean };

type ProfileRow = {
  bio: string;
  status: string;
  status_text: string;
  links: { label: string; url: string }[];
  avatar_key: string | null;
  avatar_animated: boolean;
  banner_key: string | null;
  banner_animated: boolean;
  accent: string;
  banner_color: string;
  frame: string;
  theme: string;
  effect: string;
  privacy: Privacy;
  online: boolean;
};

async function profileRow(userId: number) {
  const [p] = await sql<ProfileRow[]>`
    select p.*, exists (select 1 from sessions s where s.user_id = p.user_id and s.revoked_at is null and s.last_seen_at > now() - interval '5 minutes') as online
    from profiles p where p.user_id = ${userId}`;
  return p!;
}

async function badgesOf(userId: number) {
  return sql<{ code: string; name: string; description: string }[]>`
    select b.code, b.name, b.description from user_badges ub join badges b on b.code = ub.badge
    where ub.user_id = ${userId} order by b.sort`;
}

function profileJson(p: ProfileRow, self: boolean) {
  const privacy = p.privacy ?? {};
  // «Невидимка» для других — не в сети; статус «в сети» показываем, только если человек правда заходил последние 5 минут
  const presence = !p.online || p.status === 'invisible' ? 'offline' : p.status;
  return {
    bio: p.bio,
    status: self ? p.status : privacy.hideActivity ? null : presence,
    presence: self ? presence : privacy.hideActivity ? null : presence,
    statusText: self || !privacy.hideActivity ? p.status_text : '',
    links: self || !privacy.hideLinks ? p.links : [],
    avatar: mediaUrl(p.avatar_key),
    avatarAnimated: p.avatar_animated,
    banner: mediaUrl(p.banner_key),
    bannerAnimated: p.banner_animated,
    accent: p.accent,
    bannerColor: p.banner_color,
    frame: p.frame,
    theme: p.theme,
    effect: p.effect,
    ...(self ? { privacy } : {}),
  };
}

/** Всё о себе: для приложения после входа. */
export async function getMe(userId: number) {
  const u = (await userById(userId))!;
  const [[pk], p, badges] = await Promise.all([sql<{ n: number }[]>`select count(*)::int as n from passkeys where user_id = ${userId}`, profileRow(userId), badgesOf(userId)]);
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    email: u.email,
    emailVerified: !!u.email_verified_at,
    phone: u.phone,
    phoneVerified: !!u.phone_verified_at,
    createdAt: u.created_at,
    security: { mfa: !!u.totp_enabled_at, passkeys: pk?.n ?? 0 },
    profile: profileJson(p, true),
    badges,
  };
}

/** Публичная страница: то, что человек разрешил показывать. */
export async function getPublicProfile(username: string, viewerId: number) {
  const [u] = await sql<{ id: bigint; username: string; display_name: string; created_at: Date }[]>`
    select id, username, display_name, created_at from users where username = ${username} and disabled_at is null`;
  if (!u) return null;
  const id = num(u.id);
  const self = id === viewerId;
  const [p, badges] = await Promise.all([profileRow(id), badgesOf(id)]);
  const privacy = p.privacy ?? {};
  return {
    id,
    username: u.username,
    displayName: u.display_name,
    joinedAt: self || !privacy.hideJoined ? u.created_at : null,
    self,
    profile: profileJson(p, self),
    badges: self || !privacy.hideBadges ? badges : [],
    communities: [] as { id: number; name: string }[], // сообщества появятся в 0.3
  };
}
