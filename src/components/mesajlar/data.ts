/**
 * Mesajlar sorguları. Hem sunucu hem tarayıcı Supabase istemcisiyle çalışır (RLS kiracı + bayrağı süzer).
 * database.types.ts Messenger tablolarını henüz bilmediği için istemci tipsiz kullanılır.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanSearch,
  MESSAGE_COLUMNS,
  PAGE_SIZE,
  THREAD_COLUMNS,
  type Attachment,
  type Msg,
  type QuickReply,
  type Thread,
  type ThreadFilter,
} from "./model";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Sb = SupabaseClient<any, "public", any>;

/** Tipli istemciyi bu dosyadaki tipsiz görünüme çevirir. */
export const untyped = (client: unknown): Sb => client as Sb;

const BUCKET = "messenger-media";
const SIGN_SECONDS = 3600;

export type MemberName = { id: string; full_name: string };
export type CustomerRef = { id: string; full_name: string } | "hidden";

export async function fetchThreads(
  sb: Sb,
  opts: { filter?: ThreadFilter; search?: string; before?: string | null } = {},
): Promise<{ threads: Thread[]; hasMore: boolean }> {
  let q = sb.from("messenger_threads").select(THREAD_COLUMNS).order("last_message_at", { ascending: false }).limit(PAGE_SIZE + 1);
  if (opts.filter === "unread") q = q.gt("unread_count", 0);
  if (opts.filter === "nocustomer") q = q.is("customer_id", null);
  const term = cleanSearch(opts.search ?? "");
  if (term) q = q.or(`full_name.ilike.%${term}%,last_snippet.ilike.%${term}%`);
  if (opts.before) q = q.lt("last_message_at", opts.before);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Thread[];
  return { threads: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}

export async function fetchThread(sb: Sb, id: string): Promise<Thread | null> {
  const { data } = await sb.from("messenger_threads").select(THREAD_COLUMNS).eq("id", id).maybeSingle();
  return (data as Thread | null) ?? null;
}

/** Ek kayıtları + imzalı adresler. Dönüş: mesaj kimliği -> ekler. */
export async function fetchAttachments(sb: Sb, messageIds: string[]): Promise<Record<string, Attachment[]>> {
  const result: Record<string, Attachment[]> = {};
  if (!messageIds.length) return result;
  const { data } = await sb
    .from("messenger_attachments")
    .select("id, message_id, kind, storage_path, position")
    .in("message_id", messageIds)
    .order("position");
  const rows = (data ?? []) as { id: string; message_id: string; kind: Attachment["kind"]; storage_path: string | null }[];
  const paths = rows.filter((r) => r.kind === "image" && r.storage_path).map((r) => r.storage_path as string);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await sb.storage.from(BUCKET).createSignedUrls(paths, SIGN_SECONDS);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  for (const r of rows) {
    (result[r.message_id] ??= []).push({
      id: r.id,
      kind: r.kind,
      url: r.storage_path ? (urls.get(r.storage_path) ?? null) : null,
    });
  }
  return result;
}

export async function withAttachments(sb: Sb, rows: Omit<Msg, "attachments">[]): Promise<Msg[]> {
  const att = await fetchAttachments(sb, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, attachments: att[r.id] ?? [] }));
}

/** Son 50 mesaj (before verilirse ondan öncekiler). Dönüş zaman sırasındadır (eskiden yeniye). */
export async function fetchMessages(
  sb: Sb,
  threadId: string,
  before?: string | null,
): Promise<{ messages: Msg[]; hasMore: boolean }> {
  let q = sb
    .from("messenger_messages")
    .select(MESSAGE_COLUMNS)
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as Omit<Msg, "attachments">[]).slice(0, PAGE_SIZE).reverse();
  const hasMore = (data ?? []).length > PAGE_SIZE;
  return { messages: await withAttachments(sb, rows), hasMore };
}

export async function fetchQuickReplies(sb: Sb): Promise<QuickReply[]> {
  const { data } = await sb.from("quick_replies").select("id, title, body").order("position").order("created_at");
  return (data ?? []) as QuickReply[];
}

export async function fetchMembers(sb: Sb): Promise<MemberName[]> {
  const { data } = await sb.from("members").select("id, full_name");
  return (data ?? []) as MemberName[];
}

/** Müşteri RLS ile görünüyorsa kimlik ve ad, görünmüyorsa "hidden". */
export async function fetchCustomerRef(sb: Sb, customerId: string): Promise<CustomerRef> {
  const { data } = await sb.from("customers").select("id, full_name").eq("id", customerId).maybeSingle();
  return data ? (data as { id: string; full_name: string }) : "hidden";
}

/** Menü rozeti için: bayrak ve okunmamış toplamı. */
export async function messengerNav(sb: Sb): Promise<{ enabled: boolean; unread: number }> {
  const { data: on } = await sb.rpc("has_feature", { p_key: "messenger" });
  if (on !== true) return { enabled: false, unread: 0 };
  const { data } = await sb.from("messenger_threads").select("unread_count").gt("unread_count", 0).limit(1000);
  const unread = ((data ?? []) as { unread_count: number }[]).reduce((n, r) => n + r.unread_count, 0);
  return { enabled: true, unread };
}

/** Sunucu bileşenlerinde saat okuma (render içinde doğrudan Date.now çağrısı lint'e takılır). */
export const serverClock = (): number => Date.now();
