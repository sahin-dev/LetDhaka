/** Admin decisions about agents: applications, areas, suspension and removal. */
import "server-only";
import type { Types } from "mongoose";
import { logAdmin } from "./admin";
import { cancelAgreements, cancelViewings, endMandate, holdAgentListings } from "./agents";
import { fail } from "./api";
import { getArea } from "./areas";
import { AgentApplication, AgentProfile, Listing, Mandate, Notification, User, type UserDoc } from "./models";

type Id = Types.ObjectId | string;

const names = (areas: string[]) => areas.map((a) => getArea(a)?.name ?? a).join(", ");

const tell = (user: Id, audience: "any" | "agent", title: string, body: string, link: string) =>
  Notification.create({ user, audience, kind: "agent", title, body, link });

export async function decideApplication(admin: UserDoc, id: Id, action: "approve" | "info" | "reject", note: string, areas?: string[]) {
  const app = await AgentApplication.findById(id);
  if (!app) fail(404, "Application not found.");
  const a = app!;
  if (a.status !== "pending") fail(409, "This application has already been answered. Refresh to see its latest state.");
  if (action !== "approve" && note.length < 3) fail(400, action === "info" ? "Say what the applicant should add." : "Give a reason. The applicant sees it.");

  const user = await User.findById(a.user);
  if (!user) fail(404, "The applicant no longer exists.");
  const u = user!;
  let granted: string[] = [];
  if (action === "approve") {
    if (u.status === "suspended") fail(409, "This account is suspended.");
    if (u.roles.includes("admin")) fail(409, "Admin accounts cannot be agents.");
    if (u.identity?.status !== "verified") fail(409, "Verify the applicant’s National ID first.");
    granted = areas?.length ? a.areas.filter((x: string) => areas.includes(x)) : [...a.areas];
    if (!granted.length) fail(400, "Approve at least one of the areas applied for.");
  }

  a.status = action === "approve" ? "approved" : action === "info" ? "info_requested" : "rejected";
  a.open = action === "info";
  a.note = note;
  a.reviewedBy = admin._id;
  a.reviewedAt = new Date();
  await a.save();

  if (action === "approve") {
    await AgentProfile.findOneAndUpdate(
      { user: u._id },
      {
        $set: {
          status: "active",
          statusReason: "",
          statusAt: new Date(),
          type: a.type,
          displayName: a.displayName,
          tradeLicenceNo: a.tradeLicenceNo,
          areas: granted,
          defaultFee: a.proposedFee,
          officeAddress: a.officeAddress,
          about: a.about,
          approvedAt: new Date(),
        },
      },
      { upsert: true },
    );
    await User.updateOne({ _id: u._id }, { $addToSet: { roles: "agent" } });
    await tell(u._id, "any", "You are approved as an agent", `Areas: ${names(granted)}. Switch to your agent account from the account menu.`, "/become-agent/status");
  } else {
    await tell(u._id, "any", action === "info" ? "We need more for your agent application" : "Your agent application was not approved", note, "/become-agent/status");
  }
  await logAdmin(
    admin,
    `agent.${action}`,
    { type: "agent", id: a._id, subject: u._id, label: a.displayName },
    action === "approve" ? `Areas: ${names(granted)}${note ? `. ${note}` : ""}` : note,
  );
  return a.status;
}

/** Takes away the agent account. The person keeps their tenant and owner accounts. */
async function removeAgentRole(userId: Id) {
  await User.updateOne({ _id: userId }, { $pull: { roles: "agent" } });
  await User.updateOne({ _id: userId, activeRole: "agent" }, { $set: { activeRole: "tenant" } });
}

export async function setAgentStatus(admin: UserDoc, userId: Id, action: "suspend" | "revoke" | "reinstate", note: string) {
  const profile = await AgentProfile.findOne({ user: userId });
  if (!profile) fail(404, "Agent not found.");
  const p = profile!;
  const from = { suspend: ["active"], revoke: ["active", "suspended"], reinstate: ["suspended"] }[action];
  if (!from.includes(p.status)) fail(409, `This agent is ${p.status}. Refresh to see the latest state.`);
  if (action !== "reinstate" && note.length < 3) fail(400, "Record why.");

  p.status = action === "suspend" ? "suspended" : action === "revoke" ? "revoked" : "active";
  p.statusReason = action === "reinstate" ? "" : note;
  p.statusAt = new Date();
  await p.save();
  const result = { pausedListings: 0, cancelledViewings: 0, endedMandates: 0 };

  if (action === "reinstate") {
    await User.updateOne({ _id: userId }, { $addToSet: { roles: "agent" } });
    await Listing.updateMany({ agent: userId, "moderation.hold": "agent", area: { $in: p.areas } }, { $set: { "moderation.hold": null, "moderation.note": "" } });
    await tell(userId, "any", "Your agent account is active again", "Paused listings stay paused until you resume them.", "/become-agent/status");
  } else {
    await removeAgentRole(userId);
    result.pausedListings = await holdAgentListings(userId, `Paused because the agent account is ${p.status}`);
    result.cancelledViewings = await cancelViewings({ agent: userId }, "ToLet Dhaka cancelled this visit because the agent’s account is under review.", true);
    await cancelAgreements({ agent: userId }, ["draft", "sent", "changes_requested", "signing"], "The agent’s account is under review. Please do not pay them anything.");
    if (action === "revoke") {
      for (const m of await Mandate.find({ agent: userId, open: true }).select("_id").lean()) {
        await endMandate(m._id, "admin", "The agent is no longer approved.");
        result.endedMandates++;
      }
    } else {
      for (const m of await Mandate.find({ agent: userId, status: "active" }).select("owner").lean()) {
        await Notification.create({
          user: m.owner,
          audience: "landlord",
          kind: "mandate",
          title: "Your agent is suspended",
          body: "Your listing is paused. You can end the arrangement and list the home yourself.",
          link: "/dashboard#agents",
        });
      }
    }
    await tell(userId, "any", action === "suspend" ? "Your agent account is suspended" : "Your agent approval was withdrawn", note, "/become-agent/status");
  }
  await logAdmin(admin, `agent.${action}`, { type: "agent", id: p._id, subject: userId, label: p.displayName }, note);
  return result;
}

/** Pauses listings outside the areas (and cancels their visits). Regained areas can lift the hold. */
export async function applyAreas(userId: Id, areas: string[], liftHolds: boolean) {
  const outside = await Listing.find({ agent: userId, area: { $nin: areas } }).distinct("_id");
  const paused = await holdAgentListings(userId, "Paused because this area is no longer on your agent account", { area: { $nin: areas } });
  if (outside.length) await cancelViewings({ agent: userId, listing: { $in: outside } }, "The agent no longer covers this area.", false);
  if (liftHolds) await Listing.updateMany({ agent: userId, "moderation.hold": "agent", area: { $in: areas } }, { $set: { "moderation.hold": null, "moderation.note": "" } });
  return paused;
}

/** Replaces an agent's areas. */
export async function setAgentAreas(admin: UserDoc, userId: Id, areas: string[], note: string) {
  const profile = await AgentProfile.findOne({ user: userId });
  if (!profile) fail(404, "Agent not found.");
  const p = profile!;
  if (p.status === "revoked") fail(409, "This agent is no longer approved.");
  const next = [...new Set(areas)];
  const declined = !!p.areaRequest?.areas?.length && next.length === p.areas.length && next.every((a) => p.areas.includes(a));
  p.areas = next;
  p.set("areaRequest", { areas: [], note: "", at: null });
  await p.save();
  const paused = await applyAreas(userId, p.areas, p.status === "active");
  await tell(userId, "agent", declined ? "Your area request was declined" : "Your areas changed", `You can now list in: ${names(p.areas) || "no areas"}.${note ? ` ${note}` : ""}`, "/agent/profile");
  await logAdmin(admin, "agent.areas", { type: "agent", id: p._id, subject: userId, label: p.displayName }, `${names(p.areas) || "none"}${note ? `. ${note}` : ""}`);
  return { pausedListings: paused };
}
