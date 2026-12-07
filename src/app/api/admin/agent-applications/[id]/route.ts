import { z } from "zod";
import { authedAdmin } from "@/lib/admin";
import { decideApplication } from "@/lib/agent-admin";
import { assertId, handler, parseBody } from "@/lib/api";

const Body = z.object({
  action: z.enum(["approve", "info", "reject"]),
  note: z.string().trim().max(500).default(""),
  areas: z.array(z.string()).max(40).optional(),
});

export const POST = handler(async (req, ctx: RouteContext<"/api/admin/agent-applications/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const { action, note, areas } = await parseBody(req, Body);
  return { ok: true, status: await decideApplication(admin, assertId(id), action, note, areas) };
});
