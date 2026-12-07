import { ApplicationInput, applyBlocker, checkApplication } from "@/lib/agent-application";
import { assertId, authedMember, fail, handler, parseBody } from "@/lib/api";
import { AgentApplication, type UserDoc } from "@/lib/models";

async function mine(id: string, user: UserDoc) {
  const app = await AgentApplication.findById(assertId(id));
  if (!app || String(app.user) !== String(user._id)) fail(404, "Application not found.");
  if (!app!.open) fail(409, "This application is closed.");
  return app!;
}

/** Update an open application; it goes back to the review queue. */
export const PATCH = handler(async (req, ctx: RouteContext<"/api/agent-applications/[id]">) => {
  const { id } = await ctx.params;
  const user = await authedMember();
  const app = await mine(id, user);
  const input = await parseBody(req, ApplicationInput);
  const blocker = await applyBlocker(user);
  if (blocker) fail(409, blocker);
  app.set({ ...(await checkApplication(user, input)), status: "pending", submittedAt: new Date(), note: "", acceptedCodeAt: new Date() });
  await app.save();
  return { id, status: app.status };
});

/** Withdraw an application. */
export const DELETE = handler(async (_req, ctx: RouteContext<"/api/agent-applications/[id]">) => {
  const { id } = await ctx.params;
  const app = await mine(id, await authedMember());
  app.status = "withdrawn";
  app.open = false;
  await app.save();
  return { ok: true };
});
