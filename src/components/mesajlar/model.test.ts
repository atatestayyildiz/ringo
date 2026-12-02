import { describe, expect, it } from "vitest";
import {
  buildChatItems,
  cleanSearch,
  dayLabel,
  filterQuickReplies,
  fullStamp,
  stampLabel,
  insertQuickReply,
  matchesThread,
  mergeMessages,
  metaLabel,
  replyWindow,
  shortTime,
  slashQuery,
  snippetLine,
  totalUnread,
  upsertThread,
  type Msg,
  type Thread,
} from "./model";

const NOW = new Date("2026-12-02T12:00:00+03:00");

function msg(id: string, iso: string, over: Partial<Msg> = {}): Msg {
  return {
    id,
    thread_id: "t1",
    direction: "in",
    source: null,
    body: id,
    sender_member_id: null,
    status: "sent",
    error: null,
    created_at: iso,
    attachments: [],
    ...over,
  };
}

function thread(id: string, over: Partial<Thread> = {}): Thread {
  return {
    id,
    full_name: "Ayşe Demir",
    customer_id: null,
    last_inbound_at: "2026-12-02T11:00:00+03:00",
    last_message_at: "2026-12-02T11:00:00+03:00",
    last_snippet: "Merhaba",
    last_direction: "in",
    unread_count: 0,
    ...over,
  };
}

describe("zaman", () => {
  it("gün ayracı", () => {
    expect(dayLabel("2026-12-02T09:00:00+03:00", NOW)).toBe("Bugün");
    expect(dayLabel("2026-12-01T23:30:00+03:00", NOW)).toBe("Dün");
    expect(dayLabel("2026-11-12T10:00:00+03:00", NOW)).toBe("12 Kasım");
    expect(dayLabel("2025-11-12T10:00:00+03:00", NOW)).toBe("12 Kasım 2025");
  });

  it("liste için kısa zaman", () => {
    expect(shortTime("2026-12-02T11:59:40+03:00", NOW)).toBe("şimdi");
    expect(shortTime("2026-12-02T11:55:00+03:00", NOW)).toBe("5 dk");
    expect(shortTime("2026-12-02T08:30:00+03:00", NOW)).toBe("3 sa");
    expect(shortTime("2026-12-01T23:00:00+03:00", NOW)).toBe("Dün");
    expect(shortTime("2026-11-12T10:00:00+03:00", NOW)).toBe("12 Kas");
    expect(shortTime("2025-11-12T10:00:00+03:00", NOW)).toContain("2025");
  });

  it("24 saat penceresi", () => {
    expect(replyWindow(null, NOW).open).toBe(false);
    const w = replyWindow("2026-12-02T01:00:00+03:00", NOW);
    expect(w.open).toBe(true);
    expect(w.label).toBe("Cevap için 13 sa kaldı");
    expect(replyWindow("2026-12-01T12:30:00+03:00", NOW).label).toBe("Cevap için 30 dk kaldı");
    // sınır: tam 24 saat dolunca kapalı (DB: last_inbound_at > now - 24 sa)
    expect(replyWindow("2026-12-01T12:00:00+03:00", NOW).open).toBe(false);
    expect(replyWindow("2026-11-30T12:00:00+03:00", NOW).open).toBe(false);
  });
});

describe("gruplama", () => {
  it("ardışık balonlar gruplanır, gün ayracı eklenir", () => {
    const items = buildChatItems(
      [
        msg("a", "2026-12-01T10:00:00+03:00"),
        msg("b", "2026-12-01T10:01:00+03:00"),
        msg("c", "2026-12-01T10:02:00+03:00"),
        msg("d", "2026-12-02T09:00:00+03:00", { direction: "out", source: "ringo", sender_member_id: "m1" }),
      ],
      NOW,
    );
    expect(items.map((i) => i.type)).toEqual(["day", "msg", "msg", "msg", "day", "msg"]);
    const pos = items.filter((i) => i.type === "msg").map((i) => (i.type === "msg" ? i.pos : ""));
    expect(pos).toEqual(["first", "middle", "last", "single"]);
    const last = items[items.length - 1];
    expect(last.type === "msg" && last.showMeta).toBe(true);
    const inLast = items[3];
    expect(inLast.type === "msg" && inLast.showMeta).toBe(false);
  });

  it("ayraç gün ve saati birlikte yazar; aynı gün 1 saatten uzun arada yeni ayraç", () => {
    expect(stampLabel("2026-12-02T18:47:00+03:00", NOW)).toBe("Bugün 18:47");
    expect(stampLabel("2026-11-09T14:42:00+03:00", NOW)).toBe("9 Kasım 14:42");
    expect(fullStamp("2026-12-02T09:05:00+03:00")).toBe("2 Aralık 2026 09:05");
    const items = buildChatItems(
      [
        msg("a", "2026-12-02T10:00:00+03:00"),
        msg("b", "2026-12-02T10:50:00+03:00"),
        msg("c", "2026-12-02T12:00:00+03:00"),
      ],
      NOW,
    );
    expect(items.map((i) => (i.type === "day" ? i.label : i.type))).toEqual(["Bugün 10:00", "msg", "msg", "Bugün 12:00", "msg"]);
  });

  it("uzun aralık, farklı yön ya da farklı yazan grubu böler", () => {
    const items = buildChatItems(
      [
        msg("a", "2026-12-02T10:00:00+03:00"),
        msg("b", "2026-12-02T10:30:00+03:00"),
        msg("c", "2026-12-02T10:31:00+03:00", { direction: "out", source: "ringo", sender_member_id: "m1" }),
        msg("d", "2026-12-02T10:32:00+03:00", { direction: "out", source: "ringo", sender_member_id: "m2" }),
        msg("e", "2026-12-02T10:33:00+03:00", { direction: "out", source: "business_suite" }),
      ],
      NOW,
    );
    const pos = items.filter((i) => i.type === "msg").map((i) => (i.type === "msg" ? i.pos : ""));
    expect(pos).toEqual(["single", "single", "single", "single", "single"]);
  });

  it("etiket", () => {
    expect(metaLabel({ direction: "out", source: "ringo", sender_member_id: "m" }, "Ayşe")).toBe("Ayşe");
    expect(metaLabel({ direction: "out", source: "business_suite", sender_member_id: null }, null)).toBe("Business Suite");
    expect(metaLabel({ direction: "in", source: null, sender_member_id: null }, "x")).toBe("");
  });
});

describe("birleştirme", () => {
  it("aynı kimlik güncellenir, sıra zamana göredir", () => {
    const a = msg("a", "2026-12-02T10:00:00+03:00");
    const b = msg("b", "2026-12-02T10:01:00+03:00", { status: "pending", direction: "out", source: "ringo", sender_member_id: "m" });
    const merged = mergeMessages([b, a], [{ ...b, status: "sent" }]);
    expect(merged.map((m) => m.id)).toEqual(["a", "b"]);
    expect(merged[1].status).toBe("sent");
  });

  it("gerçek giden satır gelince aynı metinli iyimser mesaj düşer", () => {
    const tmp = msg("tmp:1", "2026-12-02T10:00:00+03:00", { direction: "out", source: "ringo", body: "Merhaba", status: "pending" });
    const real = msg("r1", "2026-12-02T10:00:01+03:00", { direction: "out", source: "ringo", body: "Merhaba", status: "pending" });
    const merged = mergeMessages([tmp], [real]);
    expect(merged.map((m) => m.id)).toEqual(["r1"]);
  });

  it("ek içermeyen güncelleme mevcut ekleri korur", () => {
    const withAtt = msg("a", "2026-12-02T10:00:00+03:00", { attachments: [{ id: "x", kind: "image", url: "u" }] });
    const merged = mergeMessages([withAtt], [msg("a", "2026-12-02T10:00:00+03:00")]);
    expect(merged[0].attachments).toHaveLength(1);
  });
});

describe("konuşma listesi", () => {
  it("süzgeç ve arama", () => {
    const t = thread("1", { unread_count: 2 });
    expect(matchesThread(t, "unread", "")).toBe(true);
    expect(matchesThread(thread("2"), "unread", "")).toBe(false);
    expect(matchesThread(thread("3", { customer_id: "c" }), "nocustomer", "")).toBe(false);
    expect(matchesThread(t, "all", "AYŞE")).toBe(true);
    expect(matchesThread(t, "all", "merhaba")).toBe(true);
    expect(matchesThread(t, "all", "yok")).toBe(false);
    expect(matchesThread(thread("4", { full_name: "İlker" }), "all", "ilker")).toBe(true);
    expect(matchesThread(thread("4", { full_name: "İlker" }), "all", "İLKER")).toBe(true);
  });

  it("upsert: sıralar, süzgece uymayanı çıkarır, seçiliyi korur", () => {
    const old = thread("1", { last_message_at: "2026-12-02T08:00:00+03:00" });
    const mid = thread("2", { last_message_at: "2026-12-02T09:00:00+03:00" });
    const bumped = { ...old, last_message_at: "2026-12-02T10:00:00+03:00" };
    expect(upsertThread([mid, old], bumped, "all", "", null).map((t) => t.id)).toEqual(["1", "2"]);
    const read = { ...bumped, unread_count: 0 };
    expect(upsertThread([bumped, mid], read, "unread", "", null).map((t) => t.id)).toEqual(["2"]);
    expect(upsertThread([bumped, mid], read, "unread", "", "1").map((t) => t.id)).toEqual(["1", "2"]);
  });

  it("toplam ve özet", () => {
    expect(totalUnread([{ unread_count: 2 }, { unread_count: 3 }])).toBe(5);
    expect(snippetLine({ last_snippet: "Tamam", last_direction: "out" })).toBe("Sen: Tamam");
    expect(snippetLine({ last_snippet: "Tamam", last_direction: "in" })).toBe("Tamam");
    expect(snippetLine({ last_snippet: null, last_direction: null })).toBe("");
    expect(cleanSearch(" a,b(c)% ")).toBe("a b c");
  });
});

describe("hazır cevap", () => {
  const list = [
    { id: "1", title: "Adres", body: "Mağazamız Merkez Mah. No 5" },
    { id: "2", title: "Çalışma saatleri", body: "Her gün 10-20" },
  ];
  it("slash sorgusu", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("/ad")).toBe("ad");
    expect(slashQuery("/ad ")).toBeNull();
    expect(slashQuery("merhaba /ad")).toBeNull();
    expect(slashQuery("/a\nb")).toBeNull();
  });
  it("süzme (Türkçe büyük/küçük harf)", () => {
    expect(filterQuickReplies(list, "")).toHaveLength(2);
    expect(filterQuickReplies(list, "ÇALIŞ").map((r) => r.id)).toEqual(["2"]);
    expect(filterQuickReplies(list, "merkez").map((r) => r.id)).toEqual(["1"]);
    expect(filterQuickReplies(list, "zzz")).toEqual([]);
  });
  it("ekleme", () => {
    expect(insertQuickReply("/ad", "Metin", true)).toBe("Metin");
    expect(insertQuickReply("", "Metin", false)).toBe("Metin");
    expect(insertQuickReply("Selam  ", "Metin", false)).toBe("Selam\nMetin");
  });
});
