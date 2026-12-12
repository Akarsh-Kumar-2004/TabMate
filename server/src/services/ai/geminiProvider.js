// Google Gemini, which has a free tier. Called over plain HTTPS, so no extra package is needed.
// Gemini is asked for JSON; the app still validates every reply before using it.
import { env } from '../../config/env.js';
import { COMMAND_SYSTEM, RECEIPT_SYSTEM, commandPrompt, commandSchema, receiptSchema } from './prompts.js';

async function structured({ system, parts, schema }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.geminiApiKey },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `${system}\n\nReply with JSON only, matching this JSON schema:\n${JSON.stringify(schema)}` }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  const candidate = body.candidates?.[0];
  if (!candidate) throw new Error(`Gemini returned no answer${body.promptFeedback?.blockReason ? ` (${body.promptFeedback.blockReason})` : ''}.`);
  if (candidate.finishReason === 'MAX_TOKENS') throw new Error('The model response was cut off.');
  const text = candidate.content?.parts?.map((p) => p.text || '').join('');
  if (!text) throw new Error(`The model returned no content (${candidate.finishReason || 'unknown'}).`);
  return JSON.parse(text);
}

export const interpretCommand = (text, context) =>
  structured({ system: COMMAND_SYSTEM, schema: commandSchema, parts: [{ text: commandPrompt(text, context) }] });

export const extractReceipt = (buffer, mimeType) =>
  structured({
    system: RECEIPT_SYSTEM,
    schema: receiptSchema,
    parts: [{ inlineData: { mimeType, data: buffer.toString('base64') } }, { text: 'Extract this bill.' }],
  });
