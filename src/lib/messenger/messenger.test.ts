import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { Graph } from "@/lib/meta/graph";
import { processWebhookRequest } from "@/lib/meta/process";
import { messengerMessage } from "@/lib/push/messages";
import type { PushMessage } from "@/lib/push/messages";
import { createMessengerGraph, SendError, type MessengerGraph } from "./graph";
import { isAllowedMediaUrl, parseMessaging } from "./events";
import type { DbResult, MessengerDb } from "./rpc";
import { sendPreparedMessage, WINDOW_CLOSED_TEXT } from "./send";

const PAGE = "111222333";
const PSID = "555000111";
const RINGO = "0b8d1a52-3a52-4d1e-9a3e-6d8f1c7a9e10";
const SECRET = "app-secret-xyz";

const inbound = (over: Record<string, unknown> = {}) => ({
  sender: { id: PSID },
  recipient: { id: PAGE },
  timestamp: 1_760_000_000_000,
  message: { mid: "m_in_1", text: "Merhaba", ...over },
});
const echo = (over: Record<string, unknown> = {}) => ({
  sender: { id: PAGE },
  recipient: { id: PSID },
  timestamp: 1_760_000_100_000,
  message: { mid: "m_out_1", text: "Selam", is_echo: true, app_id: 1, ...over },
});

describe("parseMessaging", () => {
  it("gelen mesaj: yön in, psid gönderen, sayfa alıcı", () => {
    const { events } = parseMessaging({ id: PAGE, messaging: [inbound()] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ direction: "in", pageId: PAGE, psid: PSID, mid: "m_in_1", text: "Merhaba", ringoMessage: null });
    expect(events[0].sentAt?.getTime()).toBe(1_760_000_000_000);
  });
  it("echo: yön out, psid alıcı, metadata UUID ise Ringo mesajı", () => {
    const { events } = parseMessaging({ messaging: [echo({ metadata: RINGO.toUpperCase() }), echo({ mid: "m_out_2", metadata: "baska-bir-sey" }), echo({ mid: "m_out_3" })] });
    expect(events[0]).toMatchObject({ direction: "out", pageId: PAGE, psid: PSID, ringoMessage: RINGO });
    expect(events[1].ringoMessage).toBeNull();
    expect(events[2].ringoMessage).toBeNull();
  });
  it("ekler: image URL taşır, diğer türler yalnız tür; bilinmeyen other", () => {
    const { events } = parseMessaging({
      messaging: [
        inbound({
          text: undefined,
          attachments: [
            { type: "image", payload: { url: "https://scontent.xx.fbcdn.net/a.jpg" } },
            { type: "audio", payload: { url: "https://cdn.fbsbx.com/b.mp4" } },
            { type: "location", payload: { coordinates: { lat: 1, long: 2 } } },
            { type: "fallback" },
          ],
        }),
      ],
    });
    expect(events[0].text).toBeNull();
    expect(events[0].attachments.map((a) => a.kind)).toEqual(["image", "audio", "location", "other"]);
    expect(events[0].attachments[0].url).toBe("https://scontent.xx.fbcdn.net/a.jpg");
  });
  it("read, delivery, postback ve bozuk kayıtlar yok sayılır", () => {
    const { events, ignored } = parseMessaging({
      messaging: [
        { sender: { id: PSID }, recipient: { id: PAGE }, timestamp: 1, read: { watermark: 1 } },
        { sender: { id: PSID }, recipient: { id: PAGE }, timestamp: 1, delivery: { mids: ["m"] } },
        { sender: { id: PSID }, recipient: { id: PAGE }, postback: { payload: "x" } },
        { sender: { id: PSID }, recipient: { id: PAGE }, message: { text: "mid yok" } },
        null,
      ],
    });
    expect(events).toEqual([]);
    expect(ignored).toBe(5);
  });
  it("gerçekçi mid biçimleri kabul edilir (noktalı, iki noktalı, dolarlı, uzun m_)", () => {
    const mids = [
      "mid.1457764197618:41d102a3e1ae206a38",
      "mid.$cAAJdkrCd2ORnva8ErFhjGm0X_Q_c",
      `m_${"AbC123-_xyz".repeat(20)}`,
    ];
    const { events, ignored, invalid } = parseMessaging({ messaging: mids.map((mid) => inbound({ mid })) });
    expect(events.map((e) => e.mid)).toEqual(mids);
    expect(ignored).toBe(0);
    expect(invalid).toEqual([]);
  });
  it("echo + metadata + ekli mesaj gerçekçi kimliklerle ayrışır", () => {
    const { events } = parseMessaging({
      messaging: [
        echo({ mid: "mid.$cAAJdkrCd2ORnva8ErFhjGm0X_Q_c", metadata: RINGO, app_id: 263902037430900 }),
        inbound({
          mid: "mid.1457764197618:41d102a3e1ae206a38",
          text: undefined,
          attachments: [{ type: "image", payload: { url: "https://scontent.xx.fbcdn.net/v/t1.15752-9/a.jpg?_nc_cat=1&oh=abc" } }],
        }),
      ],
    });
    expect(events[0]).toMatchObject({ direction: "out", ringoMessage: RINGO });
    expect(events[1]).toMatchObject({ direction: "in", text: null });
    expect(events[1].attachments).toEqual([{ kind: "image", url: "https://scontent.xx.fbcdn.net/v/t1.15752-9/a.jpg?_nc_cat=1&oh=abc" }]);
  });
  it("boş ya da 512 karakterden uzun mid atlanır ve nedeni raporlanır", () => {
    const { events, ignored, invalid } = parseMessaging({ messaging: [inbound({ mid: "   " }), inbound({ mid: "m".repeat(513) }), inbound({ mid: "m".repeat(512) })] });
    expect(events).toHaveLength(1);
    expect(ignored).toBe(2);
    expect(invalid).toEqual(["mid", "mid"]);
  });
  it("medya adresi yalnız https ve Meta alan adlarından", () => {
    expect(isAllowedMediaUrl("https://scontent.xx.fbcdn.net/a.jpg")).toBe(true);
    expect(isAllowedMediaUrl("http://scontent.xx.fbcdn.net/a.jpg")).toBe(false);
    expect(isAllowedMediaUrl("https://evil.example.com/fbcdn.net")).toBe(false);
    expect(isAllowedMediaUrl("https://fbcdn.net.evil.com/a")).toBe(false);
    expect(isAllowedMediaUrl("https://169.254.169.254/")).toBe(false);
    expect(isAllowedMediaUrl(null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Webhook entegrasyonu (process.ts): sahte admin
// ---------------------------------------------------------------------------
type Call = { fn: string; args: Record<string, unknown> };
function fakeAdmin(opts: { ingest?: Record<string, unknown>; ingestError?: boolean; threadName?: string | null; subs?: boolean } = {}) {
  const calls: Call[] = [];
  const uploads: string[] = [];
  const ingestRes = { result: "inserted", tenant_id: "t1", thread_id: "th1", message_id: "msg1", notify: true, ...opts.ingest };
  const admin = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "_messenger_ingest") return opts.ingestError ? { data: null, error: { code: "XX000", message: "ham" } } : { data: ingestRes, error: null };
      if (fn === "_messenger_push_targets") return { data: [{ member_id: "m1" }], error: null };
      return { data: null, error: null };
    },
    from: (table: string) => ({
      select: () => {
        if (table === "push_subscriptions") {
          return { in: async () => ({ data: opts.subs === false ? [] : [{ id: "s1", member_id: "m1", endpoint: "https://push/1", p256dh: "k", auth: "a" }], error: null }) };
        }
        return { eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.threadName === undefined ? null : { full_name: opts.threadName }, error: null }) }) }) };
      },
      delete: () => ({ in: async () => ({}) }),
    }),
    storage: { from: () => ({ upload: async (path: string) => (uploads.push(path), { error: null }) }) },
  };
  return { admin: admin as unknown as MessengerDb, calls, uploads };
}

const sign = (b: string) => `sha256=${createHmac("sha256", SECRET).update(b).digest("hex")}`;
const post = (obj: unknown) => {
  const b = JSON.stringify(obj);
  return new Request("http://x/api/meta/webhook", { method: "POST", body: b, headers: { "x-hub-signature-256": sign(b) } });
};
const body = (messaging: unknown[]) => ({ object: "page", entry: [{ id: PAGE, time: 1, messaging }] });

function run(f: ReturnType<typeof fakeAdmin>, messaging: unknown[], over: { graph?: MessengerGraph | null; sendPush?: ((...a: never[]) => unknown) | null; fetchImpl?: typeof fetch } = {}) {
  const sendPush = over.sendPush === undefined ? vi.fn().mockResolvedValue({ sent: 1, failed: 0, removed: [] }) : over.sendPush;
  const res = processWebhookRequest(post(body(messaging)), {
    appSecret: SECRET,
    verifyToken: "v",
    graph: {} as Graph,
    getAdmin: () => f.admin as never,
    messenger: { graph: over.graph === undefined ? null : over.graph, sendPush: sendPush as never, fetchImpl: over.fetchImpl },
  });
  return { res, sendPush };
}

describe("webhook: Messenger olayları", () => {
  it("gelen mesaj ingest edilir ve imzasız istek hiçbir şey yazmaz", async () => {
    const f = fakeAdmin();
    const bad = new Request("http://x", { method: "POST", body: JSON.stringify(body([inbound()])) });
    const r0 = await processWebhookRequest(bad, { appSecret: SECRET, verifyToken: "v", graph: {} as Graph, getAdmin: () => f.admin as never, messenger: { graph: null, sendPush: null } });
    expect(r0.status).toBe(401);
    expect(f.calls).toEqual([]);

    const { res } = run(f, [inbound()]);
    const r = await res;
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, messageIn: 1 });
    const ing = f.calls.find((c) => c.fn === "_messenger_ingest");
    expect(ing?.args).toMatchObject({
      p_page_id: PAGE,
      p_psid: PSID,
      p_mid: "m_in_1",
      p_direction: "in",
      p_text: "Merhaba",
      p_ringo_message: null,
      p_count_unread: true,
      p_attachment_kinds: [],
    });
  });

  it("yeni konuşmada ad Graph'tan alınır; adı olan konuşmada sorulmaz", async () => {
    const userName = vi.fn().mockResolvedValue("Deniz Örnek");
    const g = { userName } as unknown as MessengerGraph;
    const f1 = fakeAdmin({ threadName: null });
    await (await run(f1, [inbound()], { graph: g }).res).text();
    expect(userName).toHaveBeenCalledWith(PAGE, PSID);
    expect(f1.calls.find((c) => c.fn === "_messenger_ingest")?.args.p_name).toBe("Deniz Örnek");

    userName.mockClear();
    const f2 = fakeAdmin({ threadName: "Var Olan" });
    await (await run(f2, [inbound()], { graph: g }).res).text();
    expect(userName).not.toHaveBeenCalled();
    expect(f2.calls.find((c) => c.fn === "_messenger_ingest")?.args.p_name).toBeNull();
  });

  it("ad alınamazsa konuşma yine kaydedilir", async () => {
    const g = { userName: vi.fn().mockRejectedValue(new SendError(403, 10, null)) } as unknown as MessengerGraph;
    const f = fakeAdmin({ threadName: null });
    const r = await run(f, [inbound()], { graph: g }).res;
    expect(r.status).toBe(200);
    expect(f.calls.find((c) => c.fn === "_messenger_ingest")?.args.p_name).toBeNull();
  });

  it("echo: yön out, p_name null, metadata Ringo mesajı olarak geçer", async () => {
    const f = fakeAdmin({ ingest: { result: "matched", notify: false } });
    const { res, sendPush } = run(f, [echo({ metadata: RINGO })], { graph: { userName: vi.fn() } as unknown as MessengerGraph });
    expect(await (await res).json()).toMatchObject({ ok: true, messageEcho: 1 });
    expect(f.calls.find((c) => c.fn === "_messenger_ingest")?.args).toMatchObject({
      p_page_id: PAGE,
      p_psid: PSID,
      p_direction: "out",
      p_name: null,
      p_ringo_message: RINGO,
    });
    expect(sendPush).not.toHaveBeenCalled();
  });

  it("image eki indirilir, bucket'a yüklenir, yol kaydedilir; ses yalnız tür", async () => {
    const f = fakeAdmin();
    const fetchImpl = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } }));
    const msg = inbound({
      text: undefined,
      attachments: [
        { type: "image", payload: { url: "https://scontent.xx.fbcdn.net/a.jpg" } },
        { type: "audio", payload: { url: "https://cdn.fbsbx.com/b.mp4" } },
      ],
    });
    const r = await run(f, [msg], { fetchImpl: fetchImpl as unknown as typeof fetch }).res;
    expect(r.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(f.uploads).toEqual(["t1/th1/msg1-0.jpg"]);
    const adds = f.calls.filter((c) => c.fn === "_messenger_add_attachment").map((c) => c.args);
    expect(adds).toEqual([
      { p_message: "msg1", p_position: 0, p_kind: "image", p_storage_path: "t1/th1/msg1-0.jpg" },
      { p_message: "msg1", p_position: 1, p_kind: "audio", p_storage_path: null },
    ]);
    expect(f.calls.find((c) => c.fn === "_messenger_ingest")?.args.p_attachment_kinds).toEqual(["image", "audio"]);
  });

  it("izin verilmeyen adresten görsel indirilmez, ek yine tür olarak kaydedilir", async () => {
    const f = fakeAdmin();
    const fetchImpl = vi.fn();
    const msg = inbound({ attachments: [{ type: "image", payload: { url: "https://evil.example.com/a.jpg" } }] });
    const r = await run(f, [msg], { fetchImpl: fetchImpl as unknown as typeof fetch }).res;
    expect(r.status).toBe(200);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(f.calls.find((c) => c.fn === "_messenger_add_attachment")?.args).toMatchObject({ p_kind: "image", p_storage_path: null });
  });

  it("read, delivery yok sayılır: DB çağrısı yok, 200", async () => {
    const f = fakeAdmin();
    const r = await run(f, [{ sender: { id: PSID }, recipient: { id: PAGE }, read: { watermark: 1 } }, { sender: { id: PSID }, recipient: { id: PAGE }, delivery: { mids: ["x"] } }]).res;
    expect(r.status).toBe(200);
    expect(f.calls).toEqual([]);
  });

  it("notify true ise push hedef üyelere gider: başlık ad, gövde ilk 80 karakter, url /mesajlar?k=", async () => {
    const f = fakeAdmin({ threadName: "Deniz Örnek" });
    const long = "a".repeat(100);
    const { res, sendPush } = run(f, [inbound({ text: long })]);
    await res;
    expect(f.calls.some((c) => c.fn === "_messenger_push_targets" && c.args.p_tenant === "t1")).toBe(true);
    const [subs, msg] = (sendPush as ReturnType<typeof vi.fn>).mock.calls[0] as [{ endpoint: string }[], PushMessage];
    expect(subs[0].endpoint).toBe("https://push/1");
    expect(msg).toMatchObject({ title: "Deniz Örnek", url: "/mesajlar?k=th1" });
    expect(msg.body).toBe(`${"a".repeat(80)}…`);
  });

  it("notify false ya da VAPID yoksa push yok; ingest hatası 500 (Meta yeniden dener)", async () => {
    const f1 = fakeAdmin({ ingest: { notify: false } });
    const a = run(f1, [inbound()]);
    await a.res;
    expect(a.sendPush).not.toHaveBeenCalled();

    const f2 = fakeAdmin();
    const r2 = await run(f2, [inbound()], { sendPush: null }).res;
    expect(r2.status).toBe(200);
    expect(f2.calls.some((c) => c.fn === "_messenger_push_targets")).toBe(false);

    const f3 = fakeAdmin({ ingestError: true });
    const r3 = await run(f3, [inbound()]).res;
    expect(r3.status).toBe(500);
    expect(JSON.stringify(await r3.json())).not.toContain("ham");
  });

  it("Meta'nın gerçek mid'i ile mesaj yok sayılmaz, ingest edilir", async () => {
    const f = fakeAdmin();
    const r = await run(f, [inbound({ mid: "mid.$cAAJdkrCd2ORnva8ErFhjGm0X_Q_c" })]).res;
    expect(r.status).toBe(200);
    expect(f.calls.find((c) => c.fn === "_messenger_ingest")?.args.p_mid).toBe("mid.$cAAJdkrCd2ORnva8ErFhjGm0X_Q_c");
  });

  it("uyumsuz mid atlanır ama sunucu loguna yazılır", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeAdmin();
    const r = await run(f, [inbound({ mid: "m".repeat(600) })]).res;
    expect(r.status).toBe(200);
    expect(f.calls).toHaveLength(0);
    expect(spy.mock.calls.flat().join(" ")).toContain("uyumsuz");
    spy.mockRestore();
  });

  it("kalıcı DB hatası (22/23) olayı atlar: 200, permanent sayacı; geçici hata (40001) 500", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [code, status] of [["22023", 200], ["23505", 200], ["40001", 500], ["57014", 500], ["XX000", 500]] as const) {
      const f = fakeAdmin();
      const orig = f.admin.rpc.bind(f.admin);
      f.admin.rpc = async (fn, args) => (fn === "_messenger_ingest" ? { data: null, error: { code, message: "ham" } } : orig(fn, args));
      const r = await run(f, [inbound()]).res;
      expect(r.status).toBe(status);
      if (status === 200) expect(await r.json()).toMatchObject({ ok: true, permanent: 1 });
    }
    spy.mockRestore();
  });

  it("Messenger ham hata fırlatsa da aynı istekteki leadgen işlenir", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const tenantRpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const admin = {
      rpc: (fn: string) => {
        if (fn === "_messenger_ingest") throw new Error("ağ");
        return tenantRpc(fn);
      },
      from: () => ({}),
    };
    const r = await processWebhookRequest(
      post({ object: "page", entry: [{ id: PAGE, messaging: [inbound()], changes: [{ field: "leadgen", value: { leadgen_id: "1", page_id: PAGE } }] }] }),
      { appSecret: SECRET, verifyToken: "v", graph: {} as Graph, getAdmin: () => admin as never, messenger: { graph: null, sendPush: null } },
    );
    expect(tenantRpc).toHaveBeenCalledWith("meta_tenant_for_page");
    expect(r.status).toBe(500);
    spy.mockRestore();
  });

  it("görsel indirme hata verirse mesaj düşmez: ek yalnız tür olarak kaydedilir", async () => {
    const f = fakeAdmin();
    const fetchImpl = vi.fn().mockRejectedValue(new Error("ağ"));
    const att = [{ type: "image", payload: { url: "https://scontent.xx.fbcdn.net/a.jpg" } }];
    const r = await run(f, [inbound({ attachments: att })], { fetchImpl: fetchImpl as never }).res;
    expect(r.status).toBe(200);
    expect(f.calls.find((c) => c.fn === "_messenger_add_attachment")?.args).toMatchObject({ p_kind: "image", p_storage_path: null });
  });

  it("süre bütçesi dolduysa kalan olay işlenmez ve 500 döner", async () => {
    const f = fakeAdmin();
    const { handleMessagingEntry, emptyCounts } = await import("./handle");
    const counts = emptyCounts();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await handleMessagingEntry(f.admin, { graph: null, sendPush: null }, { messaging: [inbound()] }, counts, Date.now() - 1);
    spy.mockRestore();
    expect(counts.failed).toBe(1);
    expect(f.calls).toHaveLength(0);
  });

  it("bilinmeyen sayfa: 200, yazma yok", async () => {
    const f = fakeAdmin({ ingest: { result: "unknown_page", tenant_id: undefined, thread_id: undefined, message_id: undefined } });
    const r = await run(f, [inbound()]).res;
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ unknownPage: 1 });
  });

  it("lead webhook davranışı değişmez: messaging yokken sayaçlar eklenmez", async () => {
    const f = fakeAdmin();
    const r = await processWebhookRequest(post({ object: "page", entry: [{ id: PAGE, changes: [] }] }), {
      appSecret: SECRET,
      verifyToken: "v",
      graph: {} as Graph,
      getAdmin: () => f.admin as never,
      messenger: { graph: null, sendPush: null },
    });
    expect(await r.json()).toEqual({ ok: true });
  });
});

// ---------------------------------------------------------------------------
// Gönderme
// ---------------------------------------------------------------------------
const PREP: DbResult = { data: { message_id: "msg1", page_id: PAGE, psid: PSID, text: "Selam" }, error: null };
function sendDb() {
  const calls: Call[] = [];
  const db = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return { data: null, error: null };
    },
  };
  return { db: db as unknown as MessengerDb, calls };
}

describe("sendPreparedMessage", () => {
  it("başarı: metadata message_id, complete_send ok=true ve mid", async () => {
    const { db, calls } = sendDb();
    const sendText = vi.fn().mockResolvedValue({ messageId: "m_abc" });
    const r = await sendPreparedMessage(db, { sendText } as unknown as MessengerGraph, async () => PREP);
    expect(r).toEqual({ ok: true, messageId: "msg1" });
    expect(sendText).toHaveBeenCalledWith(PAGE, PSID, "Selam", "msg1");
    expect(calls).toEqual([{ fn: "messenger_complete_send", args: { p_message: "msg1", p_mid: "m_abc", p_ok: true, p_error: null } }]);
  });

  it("24 saat (DB ipucu): Graph çağrılmaz, Türkçe metin", async () => {
    const { db, calls } = sendDb();
    const sendText = vi.fn();
    const r = await sendPreparedMessage(db, { sendText } as unknown as MessengerGraph, async () => ({
      data: null,
      error: { code: "22023", message: "ham metin", hint: "messenger_window_closed" },
    }));
    expect(r).toEqual({ ok: false, error: WINDOW_CLOSED_TEXT });
    expect(WINDOW_CLOSED_TEXT).toBe("Müşterinin son mesajından 24 saat geçti, Facebook kuralı gereği cevap yazılamıyor.");
    expect(sendText).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it("ham DB hatası kullanıcıya gitmez", async () => {
    const { db } = sendDb();
    const r = await sendPreparedMessage(db, null, async () => ({ data: null, error: { code: "XX000", message: "relation messenger_x does not exist" } }));
    expect(r.ok).toBe(false);
    expect(r).not.toHaveProperty("messageId");
    expect(JSON.stringify(r)).not.toContain("relation");
  });

  it("Graph 24 saat hatası (kod 10 / 2018278): failed kaydı ve Türkçe metin, ham metin yok", async () => {
    const { db, calls } = sendDb();
    const sendText = vi.fn().mockRejectedValue(new SendError(400, 10, 2018278));
    const r = await sendPreparedMessage(db, { sendText } as unknown as MessengerGraph, async () => PREP);
    expect(r).toEqual({ ok: false, error: WINDOW_CLOSED_TEXT, messageId: "msg1" });
    expect(calls[0]).toMatchObject({ fn: "messenger_complete_send", args: { p_ok: false, p_error: WINDOW_CLOSED_TEXT } });
  });

  it("Graph diğer hatalar Türkçeye çevrilir; anahtar/URL sızmaz", async () => {
    const cases: [SendError, RegExp][] = [
      [new SendError(400, 190, null), /anahtar/i],
      [new SendError(400, 551, null), /şu an/],
      [new SendError(429, 4, null), /sınır/],
      [new SendError(0, null, null), /bağlanılamadı/],
      [new SendError(500, null, null), /geçici/],
    ];
    for (const [err, re] of cases) {
      const { db } = sendDb();
      const r = await sendPreparedMessage(db, { sendText: vi.fn().mockRejectedValue(err) } as unknown as MessengerGraph, async () => PREP);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toMatch(re);
        expect(r.error).not.toMatch(/HTTP|Graph|http/);
      }
    }
  });

  it("Graph yapılandırılmamışsa failed kaydı", async () => {
    const { db, calls } = sendDb();
    const r = await sendPreparedMessage(db, null, async () => PREP);
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ messageId: "msg1" });
    expect(calls[0]).toMatchObject({ fn: "messenger_complete_send", args: { p_ok: false } });
  });
});

describe("createMessengerGraph", () => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  it("sayfa anahtarı alınır, önbelleğe alınır; Send API metadata'yı message içinde taşır", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return url.includes("/messages") ? json({ message_id: "m_1", recipient_id: PSID }) : json({ access_token: "PAGE-TOK" });
    });
    const g = createMessengerGraph("SYS-TOK", fetchImpl as unknown as typeof fetch, "v23.0");
    await g.sendText(PAGE, PSID, "Selam", RINGO);
    await g.sendText(PAGE, PSID, "Tekrar", RINGO);
    expect(fetchImpl.mock.calls.filter((c) => !c[0].includes("/messages"))).toHaveLength(1);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer SYS-TOK");
    const send = calls[1];
    expect((send.init.headers as Record<string, string>).authorization).toBe("Bearer PAGE-TOK");
    expect(JSON.parse(String(send.init.body))).toEqual({
      recipient: { id: PSID },
      messaging_type: "RESPONSE",
      message: { text: "Selam", metadata: RINGO },
    });
  });
  it("userName katılımcılardan kullanıcıyı seçer (sayfa değil)", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes("conversations")
        ? json({ data: [{ participants: { data: [{ id: PAGE, name: "Sayfa Adı" }, { id: PSID, name: "Deniz Örnek" }] } }] })
        : json({ access_token: "PAGE-TOK" }),
    );
    const g = createMessengerGraph("SYS-TOK", fetchImpl as unknown as typeof fetch, "v23.0");
    expect(await g.userName(PAGE, PSID)).toBe("Deniz Örnek");
  });
  it("Graph hatası kodları SendError'a taşınır", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes("/messages") ? json({ error: { code: 10, error_subcode: 2018278, message: "gizli" } }, 400) : json({ access_token: "T" }),
    );
    const g = createMessengerGraph("S", fetchImpl as unknown as typeof fetch, "v23.0");
    await expect(g.sendText(PAGE, PSID, "x", RINGO)).rejects.toMatchObject({ code: 10, subcode: 2018278, status: 400 });
  });
});

describe("push: Messenger mesajı", () => {
  it("başlık ad, gövde metin, url konuşma", () => {
    expect(messengerMessage("Deniz Örnek", "Merhaba, fiyat nedir?", "th1")).toEqual({
      title: "Deniz Örnek",
      body: "Merhaba, fiyat nedir?",
      url: "/mesajlar?k=th1",
      tag: "messenger-th1",
    });
  });
  it("ad yoksa varsayılan başlık; boş metin; 80 karakterden uzun kesilir; satır sonları tek boşluk", () => {
    expect(messengerMessage(null, null, "t").title).toBe("Yeni mesaj");
    expect(messengerMessage("A", "  ", "t").body).toBe("Yeni mesaj");
    expect(messengerMessage("A", "x".repeat(81), "t").body).toBe(`${"x".repeat(80)}…`);
    expect(messengerMessage("A", "x".repeat(80), "t").body).toBe("x".repeat(80));
    expect(messengerMessage("A", "bir\n\n iki", "t").body).toBe("bir iki");
  });
  it("em dash yok", () => {
    const m = messengerMessage("Ad", "metin", "t");
    expect(`${m.title} ${m.body}`).not.toMatch(/—/);
  });
});
