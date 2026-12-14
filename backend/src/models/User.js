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
  },
  { timestamps: true },
);

userSchema.pre('save', hashPasswordBeforeSave);

userSchema.set('toJSON', {
  transform(_document, result) {
    delete result.password;
    delete result.__v;
    return result;
  },
});

const User = mongoose.models.User || mongoose.model('User', userSchema);

export default User;
