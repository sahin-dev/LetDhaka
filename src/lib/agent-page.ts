import "server-only";
import { redirect } from "next/navigation";
import { requireMode } from "./auth";
import { AgentProfile, type AgentProfileDoc } from "./models";

/** For pages of the agent account: the signed-in agent and their approved profile. */
export async function requireAgent(next: string) {
  const user = await requireMode("agent", next);
  const profile = await AgentProfile.findOne({ user: user._id }).lean<AgentProfileDoc>();
  if (!profile || profile.status !== "active") redirect("/become-agent/status");
  return { user, profile: profile! };
}
