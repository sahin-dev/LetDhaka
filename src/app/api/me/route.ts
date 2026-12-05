import { z } from "zod";
import { assertMode, authed, handler, parseBody } from "@/lib/api";
import { modeOf } from "@/lib/account-mode";
import { AREA_BY_SLUG } from "@/lib/areas";
import { ELIGIBILITY_KEYS, FACILITY_KEYS, UNIT_TYPE_KEYS } from "@/lib/constants";
import { User } from "@/lib/models";

const areaSlug = z.string().refine((s) => AREA_BY_SLUG.has(s), "Unknown area");

const Body = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  preferences: z
    .object({
      householdType: z.enum(ELIGIBILITY_KEYS).nullable(),
      budgetMin: z.number().int().min(0).max(10_000_000).nullable(),
      budgetMax: z.number().int().min(0).max(10_000_000).nullable(),
      areas: z.array(areaSlug).max(8),
      workArea: areaSlug.nullable(),
      unitTypes: z.array(z.enum(UNIT_TYPE_KEYS)).max(7),
      bedrooms: z.number().int().min(0).max(10).nullable(),
      mustHaves: z.array(z.enum(FACILITY_KEYS)).max(13),
      moveIn: z.string().nullable(),
    })
    .optional(),
});

export const GET = handler(async () => {
  const u = await authed();
  return { id: String(u._id), name: u.name, phone: u.phone, roles: u.roles, mode: modeOf(u), preferences: u.preferences };
});

export const PATCH = handler(async (req) => {
  const user = await authed();
  const body = await parseBody(req, Body);
  const set: Record<string, unknown> = {};
  if (body.name) set.name = body.name;
  if (body.preferences) {
    assertMode(user, "tenant"); // home preferences drive tenant search and matching
    const p = body.preferences;
    set.preferences = { ...p, moveIn: p.moveIn ? new Date(p.moveIn) : null, completed: true };
  }
  await User.updateOne({ _id: user._id }, { $set: set });
  return { ok: true };
});
