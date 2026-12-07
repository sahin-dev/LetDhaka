import { z } from "zod";
import { requireAgentProfile } from "@/lib/agents";
import { authedAs, fail, handler, parseBody } from "@/lib/api";
import { AREA_BY_SLUG } from "@/lib/areas";
import { AgentProfile } from "@/lib/models";

const Body = z.object({
  areas: z.array(z.string().refine((s) => AREA_BY_SLUG.has(s), "Unknown area")).min(1, "Choose an area").max(10),
  note: z.string().trim().max(500).default(""),
});

/** Ask ToLet Dhaka to add areas. */
export const POST = handler(async (req) => {
  const user = await authedAs("agent");
  const profile = await requireAgentProfile(user._id);
  const body = await parseBody(req, Body);
  const areas = [...new Set(body.areas)].filter((a) => !profile.areas.includes(a));
  if (!areas.length) fail(400, "You already cover those areas.");
  await AgentProfile.updateOne({ user: user._id }, { $set: { areaRequest: { areas, note: body.note, at: new Date() } } });
  return { ok: true };
});
