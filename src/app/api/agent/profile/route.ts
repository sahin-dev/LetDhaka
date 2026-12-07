import { z } from "zod";
import { applyAreas } from "@/lib/agent-admin";
import { maxFeePercent, requireAgentProfile } from "@/lib/agents";
import { authedAs, fail, handler, parseBody } from "@/lib/api";
import { AgentProfile } from "@/lib/models";
import { AgentFeeInput } from "@/lib/validation";

const Body = z.object({
  officeAddress: z.string().trim().max(200).optional(),
  workingHours: z.string().trim().max(80).optional(),
  about: z.string().trim().max(1000).optional(),
  defaultFee: AgentFeeInput.optional(),
  removeArea: z.string().optional(),
});

/** The agent's public details and default charge. Dropping an area pauses its listings; adding one needs approval. */
export const PATCH = handler(async (req) => {
  const user = await authedAs("agent");
  const profile = await requireAgentProfile(user._id);
  const { removeArea, ...fields } = await parseBody(req, Body);
  if (fields.defaultFee?.type === "percent" && fields.defaultFee.value > maxFeePercent()) {
    fail(400, `The charge cannot be more than ${maxFeePercent()}% of one month's rent.`);
  }
  let areas = [...profile.areas];
  if (removeArea) {
    if (!areas.includes(removeArea)) fail(404, "That area is not on your account.");
    if (areas.length === 1) fail(409, "Keep at least one area.");
    areas = areas.filter((a) => a !== removeArea);
  }
  await AgentProfile.updateOne({ user: user._id }, { $set: { ...fields, areas } });
  const pausedListings = removeArea ? await applyAreas(user._id, areas, false) : 0;
  return { ok: true, pausedListings };
});
