import mongoose from 'mongoose';

const leadSchema = new mongoose.Schema(
  {
    contact: { type: mongoose.Schema.Types.ObjectId, ref: 'Contact', index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company' },
    // Optional so existing and unassigned leads remain valid.
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    source: {
      type: String,
      enum: [
        'website',
        'referral',
        'social_media',
        'email_campaign',
        'event',
        'advertisement',
        'partner',
        'outbound',
        'other',
      ],
    },
    status: {
      type: String,
      enum: ['new', 'contacted', 'qualified', 'converted', 'lost'],
      default: 'new',
      index: true,
    },
    priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
    score: { type: Number, min: 0, max: 100 },
    notes: { type: String, trim: true },
  },
  { timestamps: true },
);

leadSchema.index({ notes: 'text', source: 'text', status: 'text' });
leadSchema.index({ createdAt: 1 });
leadSchema.index({ company: 1, createdAt: -1 });

const Lead = mongoose.models.Lead || mongoose.model('Lead', leadSchema);

export default Lead;
