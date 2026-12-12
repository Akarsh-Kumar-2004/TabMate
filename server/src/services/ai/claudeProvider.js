// Anthropic Claude. A provider module exports interpretCommand and extractReceipt; see ai/index.js.
import Anthropic from '@anthropic-ai/sdk';
import { env } from '../../config/env.js';
import { COMMAND_SYSTEM, RECEIPT_SYSTEM, commandPrompt, commandSchema, receiptSchema } from './prompts.js';

let client;
const getClient = () => (client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 }));

async function structured({ system, content, schema }) {
  const response = await getClient().beta.messages.create({
    model: env.aiModel,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content }],
  });
  if (response.stop_reason === 'refusal') throw new Error('The model declined this request.');
  if (response.stop_reason === 'max_tokens') throw new Error('The model response was cut off.');
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new Error('The model returned no content.');
  return JSON.parse(text);
}

export const interpretCommand = (text, context) =>
  structured({ system: COMMAND_SYSTEM, schema: commandSchema, content: commandPrompt(text, context) });

export const extractReceipt = (buffer, mimeType) =>
  structured({
    system: RECEIPT_SYSTEM,
    schema: receiptSchema,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mimeType, data: buffer.toString('base64') } },
      { type: 'text', text: 'Extract this bill.' },
    ],
  });
