import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { Authed, Me, type AuthInfo } from '../auth/auth.guard.js';
import { randomToken } from '../common/crypto.js';
import { badRequest, notFound } from '../common/errors.js';
import { limit } from '../common/ratelimit.js';
import { displayName } from '../common/rules.js';
import { cleanText, oneLine, parse } from '../common/validate.js';
import { sql } from '../db/db.js';
import { getMe, getPublicProfile } from './repo.js';
import { KEY_RE, Storage } from './storage.service.js';

export const FRAMES = ['none', 'silver', 'chrome', 'glow', 'pulse', 'thorns'] as const;
export const THEMES = ['graphite', 'silver', 'amethyst', 'ice', 'crimson', 'emerald'] as const;
export const EFFECTS = ['none', 'shimmer', 'aurora', 'particles'] as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Цвет — в виде #RRGGBB').transform((s) => s.toLowerCase());

const link = z.object({
  label: z.string().transform(oneLine).pipe(z.string().min(1, 'Подпишите ссылку').max(24, 'Подпись ссылки — до 24 символов')),
  url: z
    .string()
    .trim()
    .max(300, 'Ссылка слишком длинная')
    .refine((u) => {
      try {
        const x = new URL(u);
        return x.protocol === 'https:' && !x.username && !x.password;
      } catch {
        return false;
      }
    }, 'Ссылка должна начинаться с https://'),
});

const profilePatch = z
  .object({
    displayName,
    bio: z.string().transform((s) => cleanText(s).replace(/\n{3,}/g, '\n\n').trim()).pipe(z.string().max(190, 'О себе — до 190 символов')),
    status: z.enum(['online', 'idle', 'dnd', 'invisible'], { error: 'Неизвестный статус' }),
    statusText: z.string().transform(oneLine).pipe(z.string().max(60, 'Статус — до 60 символов')),
    links: z.array(link).max(5, 'До 5 ссылок'),
    accent: hex,
    bannerColor: hex,
    frame: z.enum(FRAMES, { error: 'Неизвестная рамка' }),
    theme: z.enum(THEMES, { error: 'Неизвестная тема' }),
    effect: z.enum(EFFECTS, { error: 'Неизвестный эффект' }),
    privacy: z.object({
      hideLinks: z.boolean().optional(),
      hideBadges: z.boolean().optional(),
      hideActivity: z.boolean().optional(),
      hideCommunities: z.boolean().optional(),
      hideJoined: z.boolean().optional(),
    }),
  })
  .partial();

type Kind = 'avatar' | 'banner';
const SPEC: Record<Kind, { max: number; w: number; h: number; aw: number; ah: number; label: string }> = {
  avatar: { max: 8 << 20, w: 512, h: 512, aw: 256, ah: 256, label: 'Аватар' },
  banner: { max: 10 << 20, w: 1500, h: 500, aw: 960, ah: 320, label: 'Баннер' },
};
const FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif']);

/** Профили: публичная страница, правка своего профиля, аватар и баннер. */
@Controller()
export class UsersController {
  constructor(private storage: Storage) {}

  @Get('users/:username') @Authed()
  async profile(@Me() me: AuthInfo, @Param('username') username: string) {
    if (!/^[A-Za-z0-9_.]{3,32}$/.test(username)) notFound('Пользователь не найден');
    const p = await getPublicProfile(username, me.userId);
    if (!p) notFound('Пользователь не найден');
    return p;
  }

  @Patch('me/profile') @Authed()
  async patch(@Me() me: AuthInfo, @Body() body: unknown) {
    await limit(`profile:${me.userId}`, 60, 3600, 'Слишком много изменений профиля');
    const b = parse(profilePatch, body);
    await sql.begin(async (tx) => {
      if (b.displayName !== undefined) await tx`update users set display_name = ${b.displayName} where id = ${me.userId}`;
      const set: Record<string, unknown> = {};
      if (b.bio !== undefined) set.bio = b.bio;
      if (b.status !== undefined) set.status = b.status;
      if (b.statusText !== undefined) set.status_text = b.statusText;
      if (b.accent !== undefined) set.accent = b.accent;
      if (b.bannerColor !== undefined) set.banner_color = b.bannerColor;
      if (b.frame !== undefined) set.frame = b.frame;
      if (b.theme !== undefined) set.theme = b.theme;
      if (b.effect !== undefined) set.effect = b.effect;
      if (b.links !== undefined) set.links = tx.json(b.links as never);
      if (b.privacy !== undefined) set.privacy = tx.json(b.privacy as never);
      const cols = Object.keys(set);
      if (cols.length) await tx`update profiles set ${tx(set, cols)}, updated_at = now() where user_id = ${me.userId}`;
    });
    return getMe(me.userId);
  }

  @Post('me/avatar') @HttpCode(200) @Authed()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: SPEC.avatar.max, files: 1, fields: 0 } }))
  avatar(@Me() me: AuthInfo, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.upload(me.userId, 'avatar', file);
  }

  @Post('me/banner') @HttpCode(200) @Authed()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: SPEC.banner.max, files: 1, fields: 0 } }))
  banner(@Me() me: AuthInfo, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.upload(me.userId, 'banner', file);
  }

  @Delete('me/avatar') @Authed()
  removeAvatar(@Me() me: AuthInfo) {
    return this.clear(me.userId, 'avatar');
  }

  @Delete('me/banner') @Authed()
  removeBanner(@Me() me: AuthInfo) {
    return this.clear(me.userId, 'banner');
  }

  /** Картинки из локальной папки (в продакшене их раздаёт хранилище S3). */
  @Get('media/:kind/:uid/:file')
  media(@Param('kind') kind: string, @Param('uid') uid: string, @Param('file') file: string, @Res() res: Response) {
    const key = `${kind}/${uid}/${file}`;
    const path = join(this.storage.root, key);
    if (!KEY_RE.test(key) || !existsSync(path)) throw new NotFoundException();
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(path);
  }

  /**
   * Принимаем только настоящие картинки: формат определяет sharp по содержимому, не по имени.
   * Картинка перекодируется в WebP — метаданные (геометка, камера) и любые «вложения» отбрасываются.
   * Анимированные GIF/WebP остаются анимированными.
   */
  private async upload(userId: number, kind: Kind, file: Express.Multer.File | undefined) {
    await limit(`upload:${userId}`, 20, 3600, 'Слишком много загрузок');
    const spec = SPEC[kind];
    if (!file?.buffer?.length) badRequest('Выберите картинку');
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
    try {
      meta = await sharp(file.buffer, { animated: true, limitInputPixels: 50_000_000 }).metadata();
    } catch {
      badRequest('Это не картинка или файл повреждён', 'not_image');
    }
    if (!meta.format || !FORMATS.has(meta.format)) badRequest('Подходят JPG, PNG, WebP, GIF и AVIF', 'not_image');
    const animated = (meta.pages ?? 1) > 1;
    if (animated && (meta.pages ?? 0) > 400) badRequest('Слишком длинная анимация (до 400 кадров)');
    const out = await sharp(file.buffer, { animated, limitInputPixels: 50_000_000 })
      .rotate()
      .resize(animated ? spec.aw : spec.w, animated ? spec.ah : spec.h, { fit: 'cover', position: 'attention' })
      .webp({ quality: animated ? 78 : 86, effort: 4 })
      .toBuffer()
      .catch(() => badRequest('Не удалось обработать картинку', 'not_image'));
    const key = `${kind === 'avatar' ? 'a' : 'b'}/${userId}/${randomToken(12)}.webp`;
    await this.storage.put(key, out);
    const col = kind === 'avatar' ? sql`avatar_key` : sql`banner_key`;
    const [old] = await sql<{ key: string | null }[]>`select ${col} as key from profiles where user_id = ${userId}`;
    if (kind === 'avatar') await sql`update profiles set avatar_key = ${key}, avatar_animated = ${animated}, updated_at = now() where user_id = ${userId}`;
    else await sql`update profiles set banner_key = ${key}, banner_animated = ${animated}, updated_at = now() where user_id = ${userId}`;
    await this.storage.remove(old?.key ?? null);
    return getMe(userId);
  }

  private async clear(userId: number, kind: Kind) {
    const [old] = await sql<{ key: string | null }[]>`
      select ${kind === 'avatar' ? sql`avatar_key` : sql`banner_key`} as key from profiles where user_id = ${userId}`;
    if (kind === 'avatar') await sql`update profiles set avatar_key = null, avatar_animated = false where user_id = ${userId}`;
    else await sql`update profiles set banner_key = null, banner_animated = false where user_id = ${userId}`;
    await this.storage.remove(old?.key ?? null);
    return getMe(userId);
  }
}
