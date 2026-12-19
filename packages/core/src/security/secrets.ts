import crypto from 'node:crypto';
import { AppError } from '@core/errors';

const VERSION = 'v1';

export type SecretBox = {
  /** plain → "v1:<iv>:<tag>:<ciphertext>" (AES-256-GCM, fresh IV each time) */
  encrypt: (plain: string) => string;
  /** stored → plain; throws SECRET_UNREADABLE if the key is wrong or the value is damaged */
  decrypt: (stored: string) => string;
};

export function createSecretBox(key: Buffer): SecretBox {
  if (key.length !== 32) throw new Error('encryption key must be 32 bytes');

  return {
    encrypt(plain) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
    },
    decrypt(stored) {
      const [version, iv, tag, ct] = stored.split(':');
      if (version !== VERSION || !iv || !tag || !ct) {
        throw new AppError('SECRET_UNREADABLE', 'Saved secret has an unknown format. Please enter it again.');
      }
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(ct, 'base64')), decipher.final()]).toString('utf8');
      } catch {
        throw new AppError(
          'SECRET_UNREADABLE',
          'Saved secret could not be decrypted (ENCRYPTION_KEY changed?). Please enter it again.',
        );
      }
    },
  };
}

/** "••••abcd" for long secrets, "••••" for short ones. Never reveals more than 4 chars. */
export function secretHint(plain: string): string {
  return plain.length >= 12 ? `••••${plain.slice(-4)}` : '••••';
}
