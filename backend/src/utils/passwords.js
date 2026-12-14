import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 12;

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function comparePassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export async function hashPasswordBeforeSave() {
  if (!this.isModified('password')) return;
  this.password = await hashPassword(this.password);
}
