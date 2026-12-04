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
