import "server-only";
import mongoose from "mongoose";

type Cache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  seed: Promise<unknown> | null;
  trustSeed?: Promise<unknown> | null;
  lifecycleDemo?: Promise<unknown> | null;
  agentDemo?: Promise<unknown> | null;
  rentReceiptsDemo?: Promise<unknown> | null;
  migrations?: Promise<unknown> | null;
};

const globalForMongo = globalThis as unknown as { __mongo?: Cache };
const cache: Cache = globalForMongo.__mongo ?? { conn: null, promise: null, seed: null };
globalForMongo.__mongo = cache;

/**
 * Connects to MongoDB once per server process and reuses the connection.
 * `npm run dev` starts a local MongoDB automatically when MONGODB_URI is not set.
 * Outside production, an empty database is filled with demo data on first connect.
 */
export async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Run `npm run dev` (starts a local MongoDB), or set MONGODB_URI in .env.local.",
    );
  }
  if (!cache.promise) {
    cache.promise = mongoose.connect(uri, { bufferCommands: false, maxPoolSize: 10 });
  }
  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    throw err;
  }

  // One-off data migrations, once per process. A failure is logged and retried on the next request.
  cache.migrations ??= import("./migrations")
    .then(async (m) => {
      await m.backfillNotificationAudience();
      await m.migrateForAgents();
    })
    .catch((err) => {
      console.error("[migrations] failed", err);
      cache.migrations = null;
    });
  await cache.migrations;

  const autoSeed = process.env.AUTO_SEED ?? (process.env.NODE_ENV !== "production" ? "true" : "false");
  if (autoSeed === "true") {
    cache.seed ??= import("./seed").then((m) => m.seedIfEmpty());
    await cache.seed;
    // Demo viewings, agreements and reviews; also added to databases seeded before those features existed.
    if (process.env.NODE_ENV !== "production") {
      cache.trustSeed ??= import("./seed").then((m) => m.seedTrustDemo());
      await cache.trustSeed;
      // Demo data must never take the site down: log, and retry on the next request.
      cache.lifecycleDemo ??= import("./seed")
        .then((m) => m.seedLifecycleDemo())
        .catch((err) => {
          console.error("[seed] lifecycle demo failed", err);
          cache.lifecycleDemo = null;
        });
      await cache.lifecycleDemo;
      cache.rentReceiptsDemo ??= import("./seed")
        .then((m) => m.seedRentDemo())
        .catch((err) => {
          console.error("[seed] rent demo failed", err);
          cache.rentReceiptsDemo = null;
        });
      await cache.rentReceiptsDemo;
      cache.agentDemo ??= import("./seed")
        .then((m) => m.seedAgentDemo())
        .catch((err) => {
          console.error("[seed] agent demo failed", err);
          cache.agentDemo = null;
        });
      await cache.agentDemo;
    }
  }
  return cache.conn;
}
