import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    uploadedBy: { type: ObjectId, ref: 'User', required: true },
    groupId: { type: ObjectId, ref: 'Group', required: true },
    expenseId: { type: ObjectId, ref: 'Expense' }, // set once the user confirms
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    mode: { type: String, enum: ['ai', 'demo', 'attachment'], required: true },
    extracted: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);
schema.index({ groupId: 1, createdAt: -1 });

export const Receipt = mongoose.model('Receipt', schema);
