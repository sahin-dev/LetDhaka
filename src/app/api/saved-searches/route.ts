import { z } from "zod";
import { authedAs, fail, handler, parseBody } from "@/lib/api";
import { describeFilters, filtersToQuery, parseFilters } from "@/lib/listings";
import { SavedSearch } from "@/lib/models";

export const GET = handler(async () => {
  const user = await authedAs("tenant");
  const items = await SavedSearch.find({ user: user._id }).sort({ createdAt: -1 }).lean();
  return { items: items.map((s) => ({ id: String(s._id), label: s.label, query: s.query })) };
});

const Body = z.object({ query: z.string().max(1000) });

export const POST = handler(async (req) => {
  const user = await authedAs("tenant");
  const body = await parseBody(req, Body);
  const filters = parseFilters(new URLSearchParams(body.query));
  const query = filtersToQuery({ ...filters, page: 1, sort: "recommended" });
  if (!query) fail(400, "Add at least one filter before saving a search.");
  if ((await SavedSearch.countDocuments({ user: user._id })) >= 20) fail(400, "You can keep up to 20 saved searches.");
  const existing = await SavedSearch.findOne({ user: user._id, query });
  if (existing) return { id: String(existing._id), label: existing.label };
  const label = describeFilters(filters);
  const s = await SavedSearch.create({ user: user._id, query, label });
  return { id: String(s._id), label };
});
