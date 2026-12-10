import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    groupId: { type: ObjectId, ref: 'Group', required: true },
    paidBy: { type: ObjectId, ref: 'User', required: true },
    paidTo: { type: ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true },
    status: { type: String, enum: ['PENDING', 'COMPLETED', 'CANCELLED'], default: 'COMPLETED' },
    note: { type: String, default: '', maxlength: 200 },
    settledAt: Date,
    createdBy: { type: ObjectId, ref: 'User', required: true },
    clientRequestId: String,
  },
  { timestamps: true }
);
schema.index({ groupId: 1, createdAt: -1 });
schema.index({ createdBy: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } });

export const Settlement = mongoose.model('Settlement', schema);
