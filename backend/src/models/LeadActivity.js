import mongoose from 'mongoose';

const leadActivitySchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true, enum: ['note', 'call', 'meeting', 'email', 'follow-up'] },
  description: { type: String, required: true, trim: true, minlength: 1, maxlength: 2000 },
  dueDate: { type: Date, default: null },
  isCompleted: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false });

leadActivitySchema.pre('validate', function validateFollowUpFields() {
  if (this.isCompleted && this.type !== 'follow-up') {
    this.invalidate('isCompleted', 'Only follow-ups can be completed.');
  }
  if (this.dueDate && this.type !== 'follow-up') {
    this.invalidate('dueDate', 'Only follow-ups can have a due date.');
  }
});

leadActivitySchema.index({ lead: 1, createdAt: -1 });
leadActivitySchema.index({ type: 1, isCompleted: 1, dueDate: 1 });

const LeadActivity = mongoose.models.LeadActivity || mongoose.model('LeadActivity', leadActivitySchema);

export default LeadActivity;
