import { messengerMessage } from "@/lib/push/messages";
import type { PushSub, SendFn } from "@/lib/push/send";
import type { MessengerDb } from "./rpc";

/** Yeni gelen mesaj için hedef üyelere web push. Hata fırlatmaz (webhook'u 500'e düşürmez); gönderilen cihaz sayısı döner. */
export async function pushNewMessage(
  admin: MessengerDb,
  send: SendFn,
  p: { tenantId: string; threadId: string; name: string | null; text: string | null },
): Promise<number> {
  try {
    const targets = await admin.rpc("_messenger_push_targets", { p_tenant: p.tenantId });
    if (targets.error) return 0;
    const ids = [...new Set(((targets.data as { member_id?: string }[] | null) ?? []).flatMap((t) => (t.member_id ? [t.member_id] : [])))];
    if (ids.length === 0) return 0;

    // push_subscriptions tipli tablo; dar yüzey yalnız Messenger tabloları içindir
    const subsRes = await (admin as unknown as PushSubsDb).from("push_subscriptions").select("id, member_id, endpoint, p256dh, auth").in("member_id", ids);
    if (subsRes.error) return 0;
    const subs: PushSub[] = (subsRes.data ?? []).map((r) => ({ id: r.id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }));
    if (subs.length === 0) return 0;

    const res = await send(subs, messengerMessage(p.name, p.text, p.threadId));
    if (res.removed.length > 0) {
      await (admin as unknown as PushSubsDb).from("push_subscriptions").delete().in("endpoint", res.removed.map((r) => r.endpoint));
    }
    return res.sent;
  } catch {
    return 0;
  }
}

type SubRow = { id: string; member_id: string; endpoint: string; p256dh: string; auth: string };
type PushSubsDb = {
  from(t: "push_subscriptions"): {
    select(cols: string): { in(col: string, v: string[]): PromiseLike<{ data: SubRow[] | null; error: unknown }> };
    delete(): { in(col: string, v: string[]): PromiseLike<unknown> };
  };
};
