import 'server-only';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const BUCKET = 'arrests';
const NAME_RE = /^[a-z0-9-]{8,64}\.webp$/;
const LOCAL_DIR = path.join(process.cwd(), '.data', 'uploads');

const isLocal = () => process.env.STORAGE_DRIVER === 'local';

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Не заданы SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export function isValidImageName(name: string): boolean {
  return NAME_RE.test(name);
}

export async function putImage(name: string, data: Buffer): Promise<void> {
  if (!isValidImageName(name)) throw new Error('bad name');
  if (isLocal()) {
    await mkdir(LOCAL_DIR, { recursive: true });
    await writeFile(path.join(LOCAL_DIR, name), data);
    return;
  }
  const { error } = await supabase().storage.from(BUCKET).upload(name, data, {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new Error(`Storage: ${error.message}`);
}

export async function removeImage(name: string): Promise<void> {
  if (!isValidImageName(name)) return;
  if (isLocal()) {
    await unlink(path.join(LOCAL_DIR, name)).catch(() => {});
    return;
  }
  await supabase().storage.from(BUCKET).remove([name]);
}

/** Только для STORAGE_DRIVER=local. */
export async function readLocalImage(name: string): Promise<Buffer | null> {
  if (!isLocal() || !isValidImageName(name)) return null;
  return readFile(path.join(LOCAL_DIR, name)).catch(() => null);
}

export function imageUrl(name: string): string {
  if (isLocal()) return `/api/uploads/${name}`;
  return `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${name}`;
}
