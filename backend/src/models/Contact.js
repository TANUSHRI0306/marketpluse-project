import mongoose from 'mongoose';

const contactSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      index: true,
    },
    jobTitle: { type: String, trim: true },
    phone: { type: String, trim: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', index: true },
  },
  { timestamps: true },
);

contactSchema.index({ firstName: 'text', lastName: 'text', email: 'text', jobTitle: 'text' });

const Contact = mongoose.models.Contact || mongoose.model('Contact', contactSchema);

export default Contact;
