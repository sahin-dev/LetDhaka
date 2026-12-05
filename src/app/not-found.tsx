import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <SearchX className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-[26px] font-semibold tracking-[-0.02em]">This page has moved out</h1>
      <p className="mt-2 max-w-md text-[15px] text-ink-500">The listing may have been rented or removed, or the link is wrong.</p>
      <div className="mt-7 flex gap-2">
        <ButtonLink href="/search">Search homes</ButtonLink>
        <ButtonLink href="/" variant="secondary">Go home</ButtonLink>
      </div>
    </div>
  );
}
