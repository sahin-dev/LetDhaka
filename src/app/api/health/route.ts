import mongoose from "mongoose";
import { connectDB } from "@/lib/db";

/** Liveness and database check for the load balancer or uptime monitor. */
export async function GET() {
  try {
    await connectDB();
    await mongoose.connection.db!.admin().ping();
    return Response.json({ ok: true, db: "up" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, db: "down" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
