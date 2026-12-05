// Resets the database and loads demo data: `npm run seed`
// Uses MONGODB_URI from the environment or .env.local; with no URI, run it while `npm run dev` is running
// (the local database listens on mongodb://127.0.0.1:27027/tolet).
import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";

loadEnvConfig(process.cwd(), true);
const uri = process.env.MONGODB_URI ?? `mongodb://127.0.0.1:${process.env.LOCAL_MONGO_PORT ?? 27027}/tolet`;

async function main() {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const { seed } = await import("../src/lib/seed");
  await mongoose.connection.db!.dropDatabase();
  const result = await seed();
  console.log(`Seeded ${result.listings} listings and ${result.users} users into ${uri.replace(/\/\/.*@/, "//***@")}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  console.error("Is MongoDB running? Start `npm run dev` in another terminal or set MONGODB_URI.");
  await mongoose.disconnect();
  process.exit(1);
});
