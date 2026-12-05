import type { Metadata } from "next";
import { requireMode } from "@/lib/auth";
import { PreferencesForm } from "./preferences-form";

export const metadata: Metadata = { title: "Home preferences" };

export default async function PreferencesPage({ searchParams }: PageProps<"/preferences">) {
  const user = await requireMode("tenant", "/preferences");
  const welcome = (await searchParams).welcome === "1";
  const p = user.preferences;
  return (
    <div className="container-page max-w-3xl py-10">
      <PreferencesForm
        welcome={welcome}
        initial={{
          householdType: p?.householdType ?? null,
          budgetMin: p?.budgetMin ?? null,
          budgetMax: p?.budgetMax ?? null,
          areas: p?.areas ?? [],
          workArea: p?.workArea ?? null,
          unitTypes: p?.unitTypes ?? [],
          bedrooms: p?.bedrooms ?? null,
          mustHaves: p?.mustHaves ?? [],
          moveIn: p?.moveIn ? new Date(p.moveIn).toISOString().slice(0, 7) : null,
        }}
      />
    </div>
  );
}
