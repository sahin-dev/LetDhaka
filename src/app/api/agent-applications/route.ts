import { ApplicationInput, applyBlocker, checkApplication } from "@/lib/agent-application";
import { authedMember, fail, handler, parseBody } from "@/lib/api";
import { AgentApplication } from "@/lib/models";

/** Apply to become an agent. Needs a verified mobile number and National ID. */
export const POST = handler(async (req) => {
  const user = await authedMember();
  const input = await parseBody(req, ApplicationInput);
  const blocker = await applyBlocker(user);
  if (blocker) fail(409, blocker);
  if (await AgentApplication.exists({ user: user._id, open: true })) fail(409, "You already have an application open.");
  const fields = await checkApplication(user, input);
  const app = await AgentApplication.create({ ...fields, user: user._id, acceptedCodeAt: new Date() });
  return { id: String(app._id), status: app.status };
});
