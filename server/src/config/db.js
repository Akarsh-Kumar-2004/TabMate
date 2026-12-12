import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { env, ROOT } from './env.js';

let embedded;

/**
 * Uses MONGODB_URI when set. Otherwise starts a local MongoDB binary that keeps its
 * data in server/.data/db, so the app runs without installing MongoDB.
 */
export async function connectDb() {
  let uri = env.mongoUri;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.join(ROOT, '.data', 'db');
    fs.mkdirSync(dbPath, { recursive: true });
    embedded = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger', dbName: 'tabmate' } });
    uri = `${embedded.getUri()}tabmate`;
    console.log('MONGODB_URI not set: using the embedded database in server/.data/db');
  }
  // The embedded server can be force-killed (Ctrl+C on Windows), so writes wait for the on-disk journal.
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000, ...(embedded && { writeConcern: { w: 1, journal: true } }) });
  } catch (err) {
    // Print the reason in one line instead of the driver's long error dump.
    const hint = /auth/i.test(err.message)
      ? 'Check the username and password in MONGODB_URI.'
      : 'Check MONGODB_URI, and in MongoDB Atlas allow connections from anywhere (Network Access, 0.0.0.0/0).';
    console.error(`Could not connect to MongoDB: ${err.message.split('\n')[0]}\n${hint}`);
    process.exit(1);
  }
}

export async function disconnectDb() {
  await mongoose.disconnect();
  await embedded?.stop({ doCleanup: false });
}
