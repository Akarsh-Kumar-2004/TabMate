import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    groupId: { type: ObjectId, ref: 'Group', required: true },
    actorId: { type: ObjectId, ref: 'User', required: true },
    action: { type: String, required: true },
    entityType: { type: String, enum: ['GROUP', 'MEMBER', 'EXPENSE', 'SETTLEMENT', 'RECEIPT'], required: true },
    entityId: { type: ObjectId },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
schema.index({ groupId: 1, createdAt: -1 });

export const Activity = mongoose.model('Activity', schema);
