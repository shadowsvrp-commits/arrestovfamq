import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { config } from '../config.js';

export const KEY_RE = /^[a-z]\/\d{1,15}\/[A-Za-z0-9_-]{16}\.webp$/;

/** Файлы: локальная папка (разработка) или S3-совместимое хранилище (продакшен). */
@Injectable()
export class Storage {
  private s3 = config.s3
    ? new S3Client({
        endpoint: config.s3.S3_ENDPOINT,
        region: config.s3.S3_REGION,
        credentials: { accessKeyId: config.s3.S3_ACCESS_KEY!, secretAccessKey: config.s3.S3_SECRET_KEY! },
        forcePathStyle: true,
      })
    : null;
  readonly root = resolve(config.MEDIA_DIR);

  async put(key: string, body: Buffer, type = 'image/webp') {
    if (!KEY_RE.test(key)) throw new Error('bad key');
    if (this.s3) {
      await this.s3.send(new PutObjectCommand({ Bucket: config.s3!.S3_BUCKET, Key: key, Body: body, ContentType: type, CacheControl: 'public, max-age=31536000, immutable' }));
      return;
    }
    const file = join(this.root, key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  async remove(key: string | null) {
    if (!key || !KEY_RE.test(key)) return;
    if (this.s3) await this.s3.send(new DeleteObjectCommand({ Bucket: config.s3!.S3_BUCKET, Key: key })).catch(() => {});
    else await rm(join(this.root, key), { force: true });
  }
}
