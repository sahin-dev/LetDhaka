// Starts `next dev`. If MONGODB_URI is not configured, first starts a local MongoDB
// (via mongodb-memory-server) that keeps its data in ./.mongo-data between runs.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);

let mongo = null;
if (!process.env.MONGODB_URI) {
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  const dbPath = path.join(process.cwd(), ".mongo-data");
  mkdirSync(dbPath, { recursive: true });
  console.log("› MONGODB_URI not set. Starting a local MongoDB (first run downloads it, ~1 minute)…");
  mongo = await MongoMemoryServer.create({
    instance: { dbPath, storageEngine: "wiredTiger", port: Number(process.env.LOCAL_MONGO_PORT ?? 27027) },
  });
  process.env.MONGODB_URI = mongo.getUri("tolet");
  console.log(`› Local MongoDB ready at ${process.env.MONGODB_URI}`);
}

const args = process.argv.slice(2);
const child = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "dev", ...args], {
  stdio: "inherit",
  env: process.env,
});

const shutdown = async (code = 0) => {
  child.kill();
  if (mongo) await mongo.stop({ doCleanup: false }).catch(() => {});
  process.exit(code);
};
child.on("exit", (code) => shutdown(code ?? 0));
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
