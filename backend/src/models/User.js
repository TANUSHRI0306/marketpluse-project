import mongoose from 'mongoose';
import { hashPasswordBeforeSave } from '../utils/passwords.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    password: {
      type: String,
      required: true,
      select: false,
      minlength: 12,
      validate: {
        validator: (password) => typeof password === 'string' && Buffer.byteLength(password, 'utf8') <= 72,
        message: 'Password must be no more than 72 bytes.',
      },
    },
    resetPasswordTokenHash: { type: String, select: false },
    resetPasswordExpiresAt: { type: Date, select: false },
    authVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true },
);

userSchema.pre('save', hashPasswordBeforeSave);

userSchema.set('toJSON', {
  transform(_document, result) {
    delete result.password;
    delete result.resetPasswordTokenHash;
    delete result.resetPasswordExpiresAt;
    delete result.authVersion;
    delete result.__v;
    return result;
  },
});

const User = mongoose.models.User || mongoose.model('User', userSchema);

export default User;
