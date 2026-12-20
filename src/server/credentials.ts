import crypto from 'crypto';

export interface CredentialRecord {
  userId: string;
  passwordHash: string;
  salt: string;
  resetToken?: string;
  resetExpiresAt?: number;
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function createCredential(userId: string, plainPassword: string): CredentialRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    userId,
    salt,
    passwordHash: hashPassword(plainPassword, salt),
  };
}

export function passwordMeetsRequirements(password: string): boolean {
  return password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password);
}

// Keep the original scrypt format while avoiding synchronous login work on the event loop.
export async function verifyLoginPassword(password: string, salt?: string, expected?: string) {
  const digest = await new Promise<Buffer>((resolve, reject) =>
    crypto.scrypt(password, salt ?? '0'.repeat(32), 64, (error, value) =>
      error ? reject(error) : resolve(value)));
  return !!expected && /^[0-9a-f]{128}$/.test(expected) &&
    crypto.timingSafeEqual(digest, Buffer.from(expected, 'hex'));
}
