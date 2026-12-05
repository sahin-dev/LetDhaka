import { z } from "zod";
import { assertId, assertMode, authed, fail, handler, parseBody } from "@/lib/api";
import { sealJson } from "@/lib/identity";
import { Notification, Tenancy, User } from "@/lib/models";
import { PoliceFormInput, policeFormProblems } from "@/lib/police-form";
import { tenancyFor, todayYmd } from "@/lib/tenancy";

/** The tenant fills in (or updates) the police information form. Saving again after filing asks the owner to refile. */
export const PUT = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const user = await authed();
  const access = await tenancyFor(assertId(id), user._id);
  if (!access) fail(404, "Tenancy not found.");
  assertMode(user, access!.role);
  if (access!.role !== "tenant") fail(403, "The tenant fills in this form.");
  const { tenancy } = access!;
  if (tenancy.status === "ended") fail(409, "This tenancy has ended.");
  const form = await parseBody(req, PoliceFormInput);
  const problems = policeFormProblems(form);
  if (problems.length) fail(400, problems[0]);

  const first = !tenancy.policeForm?.submittedAt;
  const wasFiled = !!tenancy.policeForm?.filedOn;
  await Tenancy.updateOne(
    { _id: tenancy._id },
    {
      $set: {
        "policeForm.sealed": sealJson(form),
        "policeForm.submittedAt": new Date(),
        ...(wasFiled ? { "policeForm.filedOn": "" } : {}),
      },
      $push: { events: { at: new Date(), by: user._id, action: first ? "police_form" : "police_form_updated", note: "" } },
    },
  );
  const me = await User.findById(user._id).select("name").lean();
  await Notification.create({
    user: tenancy.landlord,
    audience: "landlord",
    kind: "police_form",
    title: first
      ? `${me?.name || "Your tenant"} filled in the police information form`
      : `${me?.name || "Your tenant"} updated the police information form${wasFiled ? ". Please file the new copy" : ""}`,
    body: "Print it and hand it to your local thana.",
    link: `/tenancies/${id}/police-form`,
  });
  return { ok: true };
});

const Filed = z.object({
  thana: z.string().trim().min(2, "Enter the thana (police station)").max(60),
  filedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date you filed it"),
});

/** The owner records when and where the form was filed. */
export const PATCH = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const user = await authed();
  const access = await tenancyFor(assertId(id), user._id);
  if (!access) fail(404, "Tenancy not found.");
  assertMode(user, access!.role);
  if (access!.role !== "landlord") fail(403, "The owner records the filing.");
  const { tenancy } = access!;
  if (!tenancy.policeForm?.submittedAt) fail(409, "Your tenant has not filled in the form yet.");
  const b = await parseBody(req, Filed);
  if (b.filedOn > todayYmd()) fail(400, "The filing date cannot be in the future.");
  await Tenancy.updateOne(
    { _id: tenancy._id },
    {
      $set: { "policeForm.thana": b.thana, "policeForm.filedOn": b.filedOn },
      $push: { events: { at: new Date(), by: user._id, action: "police_form_filed", note: b.thana } },
    },
  );
  await Notification.create({
    user: tenancy.tenant,
    audience: "tenant",
    kind: "police_form",
    title: "Your owner filed the police information form",
    body: `Filed at ${b.thana} thana.`,
    link: `/tenancies/${id}/police-form`,
  });
  return { ok: true };
});
