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
  await mongoose.connect(uri, embedded ? { writeConcern: { w: 1, journal: true } } : {});
}

export async function disconnectDb() {
  await mongoose.disconnect();
  await embedded?.stop({ doCleanup: false });
}
