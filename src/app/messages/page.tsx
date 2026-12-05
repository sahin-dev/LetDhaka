import type { Metadata } from "next";
import { MessagesSquare } from "lucide-react";

export const metadata: Metadata = { title: "Messages" };

export default function MessagesIndex() {
  return (
    <div className="hidden h-full flex-col items-center justify-center px-8 text-center md:flex">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <MessagesSquare className="h-7 w-7" />
      </span>
      <h2 className="mt-4 text-lg font-semibold text-ink-900">Select a conversation</h2>
      <p className="mt-1 max-w-sm text-sm text-ink-500">Chats with owners and tenants appear here. Your phone number stays private unless you choose to share it.</p>
    </div>
  );
}
