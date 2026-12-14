import mongoose from 'mongoose';

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    website: { type: String, trim: true },
    domain: { type: String, trim: true, lowercase: true, index: true },
    industry: { type: String, trim: true },
    companySize: { type: String, trim: true },
    location: { type: String, trim: true },
    description: { type: String, trim: true },
    status: {
      type: String,
      enum: ['prospect', 'customer', 'partner', 'inactive'],
      default: 'prospect',
    },
  },
  { timestamps: true },
);

companySchema.index({ name: 'text', domain: 'text', industry: 'text', location: 'text' });

const Company = mongoose.models.Company || mongoose.model('Company', companySchema);

export default Company;
