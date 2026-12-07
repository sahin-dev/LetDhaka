import { cookies } from "next/headers";
import { memberModes, modeOf } from "@/lib/account-mode";
import { getCurrentUser } from "@/lib/auth";
import { Logo } from "./logo";
import { HeaderNav, HeaderActions, ModePill } from "./header-client";

export async function SiteHeader() {
  await cookies(); // request-time API outside the try, so Next always renders the header per request
  let user = null;
  try {
    user = await getCurrentUser();
  } catch (err) {
    console.error("[header] could not load session", err);
  }
  const me = user
    ? {
        name: user.name || "",
        phone: user.phone,
        mode: modeOf(user)!,
        modes: memberModes(user),
      }
    : null;

  return (
    <header className="sticky top-0 z-40 border-b border-ink-200 bg-ink-50/90 backdrop-blur-md print:hidden">
      <div className="container-page flex h-[60px] items-center gap-8">
        <div className="flex items-center gap-2.5">
          <Logo />
          {me && <ModePill mode={me.mode} className="hidden sm:inline-flex" />}
        </div>
        <HeaderNav mode={me?.mode ?? null} />
        <HeaderActions me={me} />
      </div>
    </header>
  );
}
