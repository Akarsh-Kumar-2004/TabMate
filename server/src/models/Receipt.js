import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    uploadedBy: { type: ObjectId, ref: 'User', required: true },
    groupId: { type: ObjectId, ref: 'Group', required: true },
    expenseId: { type: ObjectId, ref: 'Expense' }, // set once the user confirms
    // The image lives in the database because most hosts wipe the local disk on restart.
    data: { type: Buffer, required: true, select: false },
    mimeType: { type: String, required: true },
    mode: { type: String, enum: ['ai', 'demo', 'attachment'], required: true },
    extracted: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);
schema.index({ groupId: 1, createdAt: -1 });

export const Receipt = mongoose.model('Receipt', schema);
