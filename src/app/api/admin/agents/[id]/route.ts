import { z } from "zod";
import { authedAdmin } from "@/lib/admin";
import { setAgentAreas, setAgentStatus } from "@/lib/agent-admin";
import { assertId, handler, parseBody } from "@/lib/api";
import { AREA_BY_SLUG } from "@/lib/areas";

const note = z.string().trim().max(500).default("");
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["suspend", "revoke", "reinstate"]), note }),
  z.object({ action: z.literal("areas"), areas: z.array(z.string().refine((s) => AREA_BY_SLUG.has(s), "Unknown area")).max(40), note }),
]);

/** `id` is the agent's user id. */
export const POST = handler(async (req, ctx: RouteContext<"/api/admin/agents/[id]">) => {
  const { id } = await ctx.params;
  const admin = await authedAdmin();
  const body = await parseBody(req, Body);
  if (body.action === "areas") return { ok: true, ...(await setAgentAreas(admin, assertId(id), body.areas, body.note)) };
  return { ok: true, ...(await setAgentStatus(admin, assertId(id), body.action, body.note)) };
});
