import { z } from 'zod';
import * as assistant from '../services/assistantService.js';
import { aiEnabled } from '../services/ai/index.js';
import { requireMembership } from '../services/groupService.js';
import { objectId, parse } from '../validators/schemas.js';
import { ok } from '../utils/respond.js';

const draft = z.object({ groupId: objectId, items: z.array(z.object({ name: z.string().max(100) })).max(200) });

const interpretSchema = z.object({
  text: z.string().trim().min(1, 'Say or type a command').max(600, 'That command is too long'),
  context: z.object({ groupId: objectId.optional(), expenseId: objectId.optional(), draft: draft.optional() }).default({}),
  pending: z.object({ intent: z.record(z.string(), z.unknown()), field: z.string().max(140) }).optional(),
});

export const status = (_req, res) => ok(res, { aiEnabled: aiEnabled() });

export async function interpret(req, res) {
  ok(res, await assistant.interpret(req.userId, parse(interpretSchema, req.body)));
}

export async function execute(req, res) {
  ok(res, await assistant.execute(req.userId, req.body));
}

/** Receipt review uses the same assistant, with the bill on screen as its context. */
export async function assignItems(req, res) {
  const { text, groupId, items, pending } = parse(
    z.object({ text: z.string().trim().min(1).max(600), groupId: objectId, items: draft.shape.items, pending: interpretSchema.shape.pending }),
    req.body
  );
  await requireMembership(groupId, req.userId);
  ok(res, await assistant.interpret(req.userId, { text, pending, context: { draft: { groupId, items } } }));
}
