// The only shape the assistant accepts from any interpreter (LLM or built-in).
// It carries names, never database ids: ids are resolved and authorised by assistantService.
import { z } from 'zod';
import { CATEGORIES } from '../../models/Expense.js';

export const INTENTS = [
  'CREATE_GROUP', 'ADD_MEMBER', 'REMOVE_MEMBER', 'CREATE_EXPENSE', 'UPDATE_EXPENSE', 'DELETE_EXPENSE',
  'ASSIGN_ITEMS', 'QUERY_BALANCE', 'QUERY_GROUP', 'QUERY_EXPENSE', 'SUGGEST_SETTLEMENT', 'RECORD_SETTLEMENT', 'UNKNOWN',
];
export const QUERIES = ['', 'my_groups', 'group_members', 'group_spending', 'who_owes_me', 'what_i_owe', 'group_balances', 'unsettled', 'who_paid'];

const text = z.string().max(120);
const paise = z.number().int().min(0).max(1_000_000_000_00);

export const intentSchema = z.strictObject({
  intent: z.enum(INTENTS),
  query: z.enum(QUERIES).default(''),
  groupName: text.default(''),
  title: text.default(''),
  amountPaise: paise.default(0),
  category: z.enum(['', ...CATEGORIES]).default(''),
  paidBy: text.default(''),
  participants: z.array(text).max(50).default([]),
  memberName: text.default(''),
  counterparty: text.default(''),
  direction: z.enum(['', 'i_paid', 'they_paid']).default(''),
  when: z.enum(['', 'today', 'yesterday']).default(''),
  items: z.array(z.strictObject({ name: text, pricePaise: paise.default(0), assignees: z.array(text).max(50).default([]) })).max(60).default([]),
});

const str = { type: 'string' };
const int = { type: 'integer' };
const list = { type: 'array', items: str };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

/** The same shape as JSON Schema, for the model's structured output. */
export const intentJsonSchema = obj({
  intent: { type: 'string', enum: INTENTS },
  query: { type: 'string', enum: QUERIES },
  groupName: str,
  title: str,
  amountPaise: int,
  category: { type: 'string', enum: ['', ...CATEGORIES] },
  paidBy: str,
  participants: list,
  memberName: str,
  counterparty: str,
  direction: { type: 'string', enum: ['', 'i_paid', 'they_paid'] },
  when: { type: 'string', enum: ['', 'today', 'yesterday'] },
  items: { type: 'array', items: obj({ name: str, pricePaise: int, assignees: list }) },
});
