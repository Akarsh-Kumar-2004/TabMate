import { app } from './app.js';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { aiEnabled, providerName } from './services/ai/index.js';

await connectDb();
const server = app.listen(env.port, () => {
  console.log(`TabMate API on http://localhost:${env.port}`);
  console.log(aiEnabled() ? `AI: ${providerName()} (${providerName() === 'gemini' ? env.geminiModel : env.aiModel})` : 'AI: demo mode (no GEMINI_API_KEY or ANTHROPIC_API_KEY). Commands use the built-in parser.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    server.close();
    await disconnectDb();
    process.exit(0);
  });
}
