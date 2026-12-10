import { z } from 'zod';
import { CATEGORIES, SPLIT_TYPES } from '../models/Expense.js';
import { badRequest } from '../utils/errors.js';
import { MAX_PAISE } from '../services/splitEngine.js';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const paise = z.number({ error: 'Enter a valid amount' }).int('Amounts must be whole paise').min(0, 'Amount cannot be negative').max(MAX_PAISE, 'Amount is too large');
const positivePaise = paise.min(1, 'Amount must be greater than zero');
const image = z.string().max(300_000, 'Image is too large').regex(/^(data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+)?$/, 'Use a PNG, JPG or WebP image');
const name = (label) => z.string().trim().min(1, `${label} is required`).max(60, `${label} is too long`);
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));

export const registerSchema = z.object({
  name: name('Name'),
  email,
  password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long'),
});
export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required').max(72) });
export const profileSchema = z.object({ name: name('Name').optional(), avatar: image.optional() });

export const groupSchema = z.object({
  name: name('Group name'),
  description: z.string().trim().max(300).optional(),
  emoji: z.string().max(16).optional(),
  image: image.optional(),
  memberIds: z.array(objectId).max(50).optional(),
});
export const groupUpdateSchema = groupSchema.omit({ memberIds: true }).partial();
export const addMemberSchema = z.object({ userId: objectId });

export const itemSchema = z.object({
  id: objectId.optional(), // kept across edits so an item can be addressed again
  name: z.string().trim().min(1, 'Every item needs a name').max(100),
  quantity: z.number().positive('Quantity must be greater than zero').max(10000).default(1),
  unitPrice: paise.optional(),
  totalPrice: positivePaise.optional(),
  assignedMembers: z.array(objectId).default([]),
}).refine((i) => i.unitPrice !== undefined || i.totalPrice !== undefined, { message: 'Every item needs a price' });

const splitFields = {
  splitType: z.enum(SPLIT_TYPES),
  totalAmount: positivePaise.optional(),
  participants: z.array(z.object({ userId: objectId, amount: paise.optional(), percentage: z.number().min(0).max(100).optional() })).max(100).optional(),
  items: z.array(itemSchema).max(200).optional(),
  taxAmount: paise.default(0),
  serviceCharge: paise.default(0),
  tipAmount: paise.default(0),
  discountAmount: paise.default(0),
};

const needsTotal = (v) => v.splitType === 'ITEMIZED' || v.totalAmount !== undefined;

export const splitSchema = z.object(splitFields).refine(needsTotal, { message: 'Enter an amount', path: ['totalAmount'] });

export const expenseSchema = z.object({
  ...splitFields,
  title: z.string().trim().min(1, 'Give the expense a title').max(100),
  description: z.string().trim().max(500).default(''),
  category: z.enum(CATEGORIES).default('Other'),
  date: z.coerce.date().optional(),
  paidBy: objectId,
  receiptId: objectId.optional(),
  clientRequestId: z.string().max(80).optional(),
}).refine(needsTotal, { message: 'Enter an amount', path: ['totalAmount'] });

export const settlementSchema = z.object({
  paidBy: objectId,
  paidTo: objectId,
  amount: positivePaise,
  note: z.string().trim().max(200).default(''),
  status: z.enum(['PENDING', 'COMPLETED']).default('COMPLETED'),
  clientRequestId: z.string().max(80).optional(),
});
export const settlementUpdateSchema = z.object({ status: z.enum(['COMPLETED', 'CANCELLED']) });

export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw badRequest(issues[0].message, { issues });
  }
  return result.data;
}
