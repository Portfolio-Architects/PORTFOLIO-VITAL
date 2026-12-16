import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface EncryptedContactsEnvelope {
  __vital_enc: 'aes-256-gcm-v1';
  sheet: 'CONTACTS';
  iv: string;
  tag: string;
  ciphertext: string;
}

const AAD = Buffer.from('VITAL:CONTACTS:v1', 'utf-8');
const ENV_KEY_NAME = 'VITAL_CONTACTS_ENC_KEY';

let cachedDotEnvKey: string | null | undefined;

function readKeyFromLocalEnvFile(): string | null {
  if (cachedDotEnvKey !== undefined) return cachedDotEnvKey;
  // In automated tests or isolated test dirs, never auto-load the host workspace .env.local
  if (process.env.NODE_ENV === 'test' || process.env.VITAL_TEST_DATA_DIR) {
    cachedDotEnvKey = null;
    return null;
  }
  try {
    const envPath = path.join(process.cwd(), '.env.local');
    if (!fs.existsSync(envPath)) {
      cachedDotEnvKey = null;
      return null;
    }
    const raw = fs.readFileSync(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      if (k === ENV_KEY_NAME) {
        let v = trimmed.slice(eq + 1).trim();
        if (v.length >= 2 && v[0] === v[v.length - 1] && (v[0] === '"' || v[0] === "'")) {
          v = v.slice(1, -1);
        }
        cachedDotEnvKey = v || null;
        return cachedDotEnvKey;
      }
    }
  } catch {
    // Ignore read errors and fall through to null
  }
  cachedDotEnvKey = null;
  return null;
}

export function resetContactsKeyCache(): void {
  cachedDotEnvKey = undefined;
}

export function resolveContactsEncryptionKey(explicitKey?: string): Buffer | null {
  const raw = (explicitKey ?? process.env[ENV_KEY_NAME] ?? readKeyFromLocalEnvFile() ?? '').trim();
  if (!raw) return null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw, 'utf-8').digest();
}

export function isEncryptedContactsEnvelope(value: unknown): value is EncryptedContactsEnvelope {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    v.__vital_enc === 'aes-256-gcm-v1' &&
    typeof v.iv === 'string' &&
    typeof v.tag === 'string' &&
    typeof v.ciphertext === 'string'
  );
}

export function serializeContactsForDisk(data: unknown, explicitKey?: string): string {
  const key = resolveContactsEncryptionKey(explicitKey);
  if (!key) {
    return JSON.stringify(data, null, 2);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(AAD);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf-8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedContactsEnvelope = {
    __vital_enc: 'aes-256-gcm-v1',
    sheet: 'CONTACTS',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
  return JSON.stringify(envelope, null, 2);
}

export function decryptContactsIfEncrypted<T = unknown>(parsed: unknown, explicitKey?: string): T {
  if (!isEncryptedContactsEnvelope(parsed)) {
    return parsed as T;
  }
  const key = resolveContactsEncryptionKey(explicitKey);
  if (!key) {
    throw new Error(
      `[Contacts Crypto Error] Encrypted CONTACTS.json requires ${ENV_KEY_NAME} in environment or .env.local.`
    );
  }
  const iv = Buffer.from(parsed.iv, 'base64');
  const tag = Buffer.from(parsed.tag, 'base64');
  const ciphertext = Buffer.from(parsed.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf-8');
  return JSON.parse(decrypted) as T;
}
