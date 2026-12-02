import { notFound } from "next/navigation";
import { MessagesView } from "@/components/mesajlar/MessagesView";
import {
  fetchCustomerRef,
  fetchMembers,
  fetchMessages,
  fetchQuickReplies,
  fetchThread,
  fetchThreads,
  serverClock,
  untyped,
  type CustomerRef,
} from "@/components/mesajlar/data";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Mesajlar" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ k?: string | string[] }> }) {
  const { member } = await getSessionContext();
  const sb = untyped(await createClient());

  // Bayrak kapalıysa sayfa yok (DB'de RLS de aynı kuralı uygular).
  const { data: enabled } = await sb.rpc("has_feature", { p_key: "messenger" });
  if (enabled !== true) notFound();

  const raw = (await searchParams).k;
  const k = (Array.isArray(raw) ? raw[0] : raw) ?? "";

  const [list, members, quickReplies] = await Promise.all([fetchThreads(sb), fetchMembers(sb), fetchQuickReplies(sb)]);

  let selectedId: string | null = null;
  let messages: Awaited<ReturnType<typeof fetchMessages>> = { messages: [], hasMore: false };
  let customer: CustomerRef | null = null;
  let threads = list.threads;

  if (UUID.test(k)) {
    const thread = threads.find((t) => t.id === k) ?? (await fetchThread(sb, k));
    if (thread) {
      selectedId = thread.id;
      if (!threads.some((t) => t.id === thread.id)) threads = [thread, ...threads];
      messages = await fetchMessages(sb, thread.id);
      if (thread.customer_id) customer = await fetchCustomerRef(sb, thread.customer_id);
    }
  }

  return (
    <MessagesView
      initialThreads={threads}
      initialHasMoreThreads={list.hasMore}
      initialSelectedId={selectedId}
      initialMessages={messages.messages}
      initialHasMoreMessages={messages.hasMore}
      initialCustomer={customer}
      members={members}
      meId={member.id}
      quickReplies={quickReplies}
      serverNow={serverClock()}
    />
  );
}
