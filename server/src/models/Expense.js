import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
export const CATEGORIES = ['Food', 'Travel', 'Accommodation', 'Shopping', 'Groceries', 'Entertainment', 'Transport', 'Utilities', 'Other'];
export const SPLIT_TYPES = ['EQUAL', 'CUSTOM', 'PERCENTAGE', 'ITEMIZED'];

const share = new mongoose.Schema(
  { userId: { type: ObjectId, ref: 'User', required: true }, amount: { type: Number, required: true }, percentage: Number },
  { _id: false }
);

const item = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 100 },
  quantity: { type: Number, default: 1 },
  unitPrice: { type: Number, required: true },
  totalPrice: { type: Number, required: true },
  assignedMembers: [{ type: ObjectId, ref: 'User' }],
  individualShares: [share],
});

const schema = new mongoose.Schema(
  {
    groupId: { type: ObjectId, ref: 'Group', required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', maxlength: 500 },
    category: { type: String, enum: CATEGORIES, default: 'Other' },
    date: { type: Date, default: Date.now },
    totalAmount: { type: Number, required: true }, // paise
    currency: { type: String, default: 'INR' },
    paidBy: { type: ObjectId, ref: 'User', required: true },
    splitType: { type: String, enum: SPLIT_TYPES, required: true },
    participants: [share],
    items: [item],
    taxAmount: { type: Number, default: 0 },
    serviceCharge: { type: Number, default: 0 },
    tipAmount: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    receipt: { type: { receiptId: { type: ObjectId, ref: 'Receipt' }, merchant: String }, default: undefined },
    createdBy: { type: ObjectId, ref: 'User', required: true },
    clientRequestId: String, // makes a double-submitted form create only one expense
  },
  { timestamps: true }
);
schema.index({ groupId: 1, date: -1 });
schema.index({ 'participants.userId': 1, date: -1 });
schema.index({ createdBy: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } });

export const Expense = mongoose.model('Expense', schema);
