import mongoose from 'mongoose';

const campaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'email',
        'social_media',
        'content_marketing',
        'paid_search',
        'display_ads',
        'event',
        'webinar',
        'referral',
        'other',
      ],
    },
    status: {
      type: String,
      enum: ['draft', 'active', 'paused', 'completed'],
      default: 'draft',
      index: true,
    },
    startDate: { type: Date },
    endDate: {
      type: Date,
      validate: {
        validator(value) {
          return !value || !this.startDate || value >= this.startDate;
        },
        message: 'End date must be on or after the start date.',
      },
    },
    budget: { type: Number, min: 0 },
  },
  { timestamps: true },
);

campaignSchema.index({ name: 'text', type: 'text', status: 'text' });

const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', campaignSchema);

export default Campaign;
