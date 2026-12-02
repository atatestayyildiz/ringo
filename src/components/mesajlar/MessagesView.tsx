"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  linkThreadCustomer,
  markThreadRead,
  retryMessage,
  sendMessage,
  unlinkThreadCustomer,
} from "@/app/(app)/mesajlar/actions";
import { EmptyState, useToast } from "@/components/ui";
import { IconChat } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { ChatPane } from "./ChatPane";
import { suggestPhone } from "./customer";
import { AddCustomerDialog, LinkCustomerDialog } from "./CustomerDialogs";
import {
  fetchAttachments,
  fetchCustomerRef,
  fetchMessages,
  fetchThread,
  fetchThreads,
  type CustomerRef,
  type MemberName,
} from "./data";
import {
  isTmp,
  mergeMessages,
  TMP_PREFIX,
  upsertThread,
  type Msg,
  type QuickReply,
  type Thread,
  type ThreadFilter,
} from "./model";
import { ThreadList } from "./ThreadList";
import "./mesajlar.css";

const SEND_FAILED = "Mesaj gönderilemedi. Bağlantınızı kontrol edip tekrar deneyin.";
const SAVE_FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";
const CLOCK_MS = 30_000;

type SendResult = { ok: true; messageId: string } | { ok: false; error: string; messageId?: string };

type Row = Record<string, unknown>;

function pickThread(r: Row): Thread {
  return {
    id: r.id as string,
    full_name: (r.full_name as string | null) ?? null,
    customer_id: (r.customer_id as string | null) ?? null,
    last_inbound_at: (r.last_inbound_at as string | null) ?? null,
    last_message_at: r.last_message_at as string,
    last_snippet: (r.last_snippet as string | null) ?? null,
    last_direction: (r.last_direction as Thread["last_direction"]) ?? null,
    unread_count: Number(r.unread_count ?? 0),
  };
}

function pickMessage(r: Row): Msg {
  return {
    id: r.id as string,
    thread_id: r.thread_id as string,
    direction: r.direction as Msg["direction"],
    source: (r.source as Msg["source"]) ?? null,
    body: (r.body as string | null) ?? null,
    sender_member_id: (r.sender_member_id as string | null) ?? null,
    status: r.status as Msg["status"],
    error: (r.error as string | null) ?? null,
    created_at: r.created_at as string,
    attachments: [],
  };
}

export function MessagesView({
  initialThreads,
  initialHasMoreThreads,
  initialSelectedId,
  initialMessages,
  initialHasMoreMessages,
  initialCustomer,
  members,
  meId,
  quickReplies,
  serverNow,
}: {
  initialThreads: Thread[];
  initialHasMoreThreads: boolean;
  initialSelectedId: string | null;
  initialMessages: Msg[];
  initialHasMoreMessages: boolean;
  initialCustomer: CustomerRef | null;
  members: MemberName[];
  meId: string;
  quickReplies: QuickReply[];
  serverNow: number;
}) {
  const toast = useToast();
  const sb = useMemo(() => createClient(), []);
  const memberNames = useMemo(() => Object.fromEntries(members.map((m) => [m.id, m.full_name])), [members]);

  const [now, setNow] = useState(serverNow);
  const [threads, setThreads] = useState(() =>
    initialThreads.map((t) => (t.id === initialSelectedId && t.unread_count > 0 ? { ...t, unread_count: 0 } : t)),
  );
  const [hasMoreThreads, setHasMoreThreads] = useState(initialHasMoreThreads);
  const [filter, setFilter] = useState<ThreadFilter>("all");
  const [search, setSearch] = useState("");
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState(initialSelectedId);
  const [current, setCurrent] = useState<Thread | null>(() => {
    const t = initialThreads.find((x) => x.id === initialSelectedId);
    return t ? { ...t, unread_count: 0 } : null;
  });
  const [messages, setMessages] = useState(initialMessages);
  const [hasMoreMessages, setHasMoreMessages] = useState(initialHasMoreMessages);
  const [msgLoading, setMsgLoading] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [msgError, setMsgError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Record<string, CustomerRef>>(() => {
    const t = initialThreads.find((x) => x.id === initialSelectedId);
    return t?.customer_id && initialCustomer ? { [t.customer_id]: initialCustomer } : {};
  });

  // Canlı olay ve zamanlayıcı geri çağrıları güncel değerleri bu referanslardan okur.
  const selectedRef = useRef(selectedId);
  const currentRef = useRef(current);
  const filterRef = useRef(filter);
  const searchRef = useRef(search);
  const pushedRef = useRef(false);
  const [drafts] = useState(() => new Map<string, string>());
  const listSeq = useRef(0);
  const msgSeq = useRef(0);
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    selectedRef.current = selectedId;
    currentRef.current = current;
    filterRef.current = filter;
    searchRef.current = search;
  });

  /* ---------- saat ---------- */
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, CLOCK_MS);
    return () => window.clearInterval(id);
  }, []);

  /* ---------- okundu ---------- */
  const markRead = useCallback((threadId: string) => {
    setThreads((l) => l.map((t) => (t.id === threadId && t.unread_count > 0 ? { ...t, unread_count: 0 } : t)));
    setCurrent((c) => (c && c.id === threadId && c.unread_count > 0 ? { ...c, unread_count: 0 } : c));
    void markThreadRead(threadId).catch(() => undefined);
  }, []);

  /* ---------- liste ---------- */
  const reloadList = useCallback(
    async (f: ThreadFilter, s: string) => {
      const seq = ++listSeq.current;
      setListLoading(true);
      setListError(null);
      try {
        const r = await fetchThreads(sb, { filter: f, search: s });
        if (seq !== listSeq.current) return;
        setThreads(r.threads);
        setHasMoreThreads(r.hasMore);
      } catch {
        if (seq === listSeq.current) setListError("Konuşmalar yüklenemedi. Biraz sonra tekrar deneyin.");
      } finally {
        if (seq === listSeq.current) setListLoading(false);
      }
    },
    [sb],
  );

  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const id = window.setTimeout(() => void reloadList(filter, search), search ? 300 : 0);
    return () => window.clearTimeout(id);
  }, [filter, search, reloadList]);

  const loadMoreThreads = async () => {
    const last = threads[threads.length - 1];
    if (!last || listLoading) return;
    const seq = ++listSeq.current;
    setListLoading(true);
    try {
      const r = await fetchThreads(sb, { filter, search, before: last.last_message_at });
      if (seq !== listSeq.current) return;
      setThreads((l) => {
        const ids = new Set(l.map((t) => t.id));
        return [...l, ...r.threads.filter((t) => !ids.has(t.id))];
      });
      setHasMoreThreads(r.hasMore);
    } catch {
      if (seq === listSeq.current) setListError("Konuşmalar yüklenemedi. Biraz sonra tekrar deneyin.");
    } finally {
      if (seq === listSeq.current) setListLoading(false);
    }
  };

  /* ---------- konuşma seçimi ---------- */
  const openThread = useCallback(
    async (id: string, known: Thread | null) => {
      const seq = ++msgSeq.current;
      setSelectedId(id);
      setCurrent(known);
      setMessages([]);
      setHasMoreMessages(false);
      setMsgError(null);
      setMsgLoading(true);
      try {
        const [r, t] = await Promise.all([fetchMessages(sb, id), known ? Promise.resolve(known) : fetchThread(sb, id)]);
        if (seq !== msgSeq.current) return;
        setMessages(r.messages);
        setHasMoreMessages(r.hasMore);
        if (t) setCurrent((c) => c ?? t);
        else if (!known) setMsgError("Konuşma bulunamadı.");
        if ((t ?? known)?.unread_count) markRead(id);
      } catch {
        if (seq === msgSeq.current) setMsgError("Mesajlar yüklenemedi. Konuşmayı yeniden açın.");
      } finally {
        if (seq === msgSeq.current) setMsgLoading(false);
      }
    },
    [sb, markRead],
  );

  const select = (id: string) => {
    if (id === selectedRef.current) return;
    const known = threads.find((t) => t.id === id) ?? null;
    window.history.pushState(null, "", `/mesajlar?k=${id}`);
    pushedRef.current = true;
    void openThread(id, known);
  };

  const back = () => {
    if (pushedRef.current) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", "/mesajlar");
    msgSeq.current++;
    setSelectedId(null);
    setCurrent(null);
  };

  // Tarayıcı geri/ileri: adresteki ?k= değerine uy.
  useEffect(() => {
    const onPop = () => {
      const k = new URLSearchParams(window.location.search).get("k");
      if (!k) {
        pushedRef.current = false;
        msgSeq.current++;
        setSelectedId(null);
        setCurrent(null);
        return;
      }
      if (k !== selectedRef.current) void openThread(k, null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openThread]);

  // Sayfa doğrudan ?k= ile açıldıysa okunmamışı işaretle.
  useEffect(() => {
    if (initialSelectedId) {
      const t = initialThreads.find((x) => x.id === initialSelectedId);
      // Yerel durum zaten okunmuş başlar; yalnız sunucuya bildir.
      if (t && t.unread_count > 0) void markThreadRead(initialSelectedId).catch(() => undefined);
    }
    // yalnız ilk açılışta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Seçili konuşmanın müşterisi (RLS ile görünmeyebilir).
  const customerId = current?.customer_id ?? null;
  const customerKnown = customerId ? customers[customerId] : undefined;
  useEffect(() => {
    if (!customerId || customerKnown) return;
    let alive = true;
    void fetchCustomerRef(sb, customerId)
      .then((ref) => alive && setCustomers((c) => ({ ...c, [customerId]: ref })))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [sb, customerId, customerKnown]);

  /* ---------- eski mesajlar ---------- */
  const loadOlder = async () => {
    const id = selectedRef.current;
    const oldest = messages.find((m) => !isTmp(m.id));
    if (!id || !oldest || olderLoading) return;
    setOlderLoading(true);
    try {
      const r = await fetchMessages(sb, id, oldest.created_at);
      if (selectedRef.current !== id) return;
      setMessages((l) => mergeMessages(l, r.messages));
      setHasMoreMessages(r.hasMore);
    } catch {
      toast("Önceki mesajlar yüklenemedi.", "error");
    } finally {
      setOlderLoading(false);
    }
  };

  /* ---------- gönderme ---------- */
  const settle = useCallback(
    (tmpId: string, res: SendResult) => {
      if (res.ok) {
        setMessages((list) => {
          const realExists = list.some((m) => m.id === res.messageId);
          if (realExists) {
            return list
              .filter((m) => m.id !== tmpId)
              .map((m) => (m.id === res.messageId && m.status === "pending" ? { ...m, status: "sent" as const } : m));
          }
          return list.map((m) => (m.id === tmpId ? { ...m, id: res.messageId, status: "sent" as const, error: null } : m));
        });
        return;
      }
      const realId = res.messageId;
      setMessages((list) => {
        const failed = { status: "failed" as const, error: res.error };
        // Satır DB'de oluştuysa gerçek kimliğe geç: Tekrar dene aynı satırı yeniden dener, yeni satır açmaz.
        if (realId && realId !== tmpId) {
          if (list.some((m) => m.id === realId)) {
            return list.filter((m) => m.id !== tmpId).map((m) => (m.id === realId ? { ...m, ...failed } : m));
          }
          return list.map((m) => (m.id === tmpId ? { ...m, id: realId, ...failed } : m));
        }
        return list.map((m) => (m.id === tmpId ? { ...m, ...failed } : m));
      });
      toast(res.error, "error");
    },
    [toast],
  );

  const send = useCallback(
    async (text: string) => {
      const threadId = selectedRef.current;
      if (!threadId) return;
      const tmpId = `${TMP_PREFIX}${crypto.randomUUID()}`;
      const tmp: Msg = {
        id: tmpId,
        thread_id: threadId,
        direction: "out",
        source: "ringo",
        body: text,
        sender_member_id: meId,
        status: "pending",
        error: null,
        created_at: new Date().toISOString(),
        attachments: [],
      };
      setMessages((l) => mergeMessages(l, [tmp]));
      let res: SendResult;
      try {
        res = await sendMessage(threadId, text);
      } catch {
        res = { ok: false, error: SEND_FAILED };
      }
      settle(tmpId, res);
    },
    [meId, settle],
  );

  const retry = async (m: Msg) => {
    if (isTmp(m.id)) {
      setMessages((l) => l.filter((x) => x.id !== m.id));
      if (m.body) await send(m.body);
      return;
    }
    setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, status: "pending" as const, error: null } : x)));
    let res: SendResult;
    try {
      res = await retryMessage(m.id);
    } catch {
      res = { ok: false, error: SEND_FAILED };
    }
    settle(m.id, res);
  };

  /* ---------- canlı ---------- */
  useEffect(() => {
    let everSubscribed = false;
    const timers: number[] = [];

    const refreshAttachments = (messageId: string) => {
      for (const delay of [1500, 6000]) {
        timers.push(
          window.setTimeout(() => {
            void fetchAttachments(sb, [messageId])
              .then((att) => {
                const list = att[messageId];
                if (!list?.length) return;
                setMessages((l) => l.map((m) => (m.id === messageId ? { ...m, attachments: list } : m)));
              })
              .catch(() => undefined);
          }, delay),
        );
      }
    };

    const channel = sb
      .channel("messenger-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "messenger_threads" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as Row).id as string | undefined;
          if (id) setThreads((l) => l.filter((t) => t.id !== id));
          return;
        }
        let t = pickThread(payload.new as Row);
        const open = t.id === selectedRef.current;
        if (open && t.unread_count > 0 && document.visibilityState === "visible") {
          void markThreadRead(t.id).catch(() => undefined);
          t = { ...t, unread_count: 0 };
        }
        if (open) setCurrent(t);
        setThreads((l) => upsertThread(l, t, filterRef.current, searchRef.current, selectedRef.current));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "messenger_messages" }, (payload) => {
        if (payload.eventType === "DELETE") return;
        const m = pickMessage(payload.new as Row);
        if (m.thread_id !== selectedRef.current) return;
        setMessages((l) => mergeMessages(l, [m]));
        if (payload.eventType === "INSERT" && m.direction === "in") refreshAttachments(m.id);
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (everSubscribed) {
          // Bağlantı koptuktan sonra kaçırılanları yakala.
          void reloadList(filterRef.current, searchRef.current);
          const id = selectedRef.current;
          if (id) {
            void fetchMessages(sb, id)
              .then((r) => selectedRef.current === id && setMessages((l) => mergeMessages(l, r.messages)))
              .catch(() => undefined);
          }
        }
        everSubscribed = true;
      });

    const onVisible = () => {
      const id = selectedRef.current;
      const c = currentRef.current;
      if (document.visibilityState === "visible" && id && c && c.id === id && c.unread_count > 0) markRead(id);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      timers.forEach((t) => window.clearTimeout(t));
      void sb.removeChannel(channel);
    };
  }, [sb, reloadList, markRead]);

  /* ---------- mobil: sohbet açıkken alt menü gizli, klavyeye göre yükseklik ---------- */
  useEffect(() => {
    document.body.classList.toggle("msg-chat-open", !!selectedId);
    return () => document.body.classList.remove("msg-chat-open");
  }, [selectedId]);

  useEffect(() => {
    const vv = window.visualViewport;
    // Yükseklik sayfa sarmalayıcısına (başlık + kutu) uygulanır; sarmalayıcı yoksa kutunun kendisine.
    const target = (shellRef.current?.closest(".msg-page") as HTMLElement | null) ?? shellRef.current;
    if (!vv || !target) return;
    const apply = () => {
      if (window.matchMedia("(max-width: 1180px)").matches) target.style.setProperty("--msg-vh", `${vv.height}px`);
      else target.style.removeProperty("--msg-vh");
    };
    apply();
    vv.addEventListener("resize", apply);
    return () => vv.removeEventListener("resize", apply);
  }, []);

  const customer: CustomerRef | null = customerId ? (customerKnown ?? null) : null;

  /* ---------- müşteriye geçiş ---------- */
  const [dialog, setDialog] = useState<"add" | "link" | null>(null);

  // Bağlantı değişince başlık ve liste hemen güncellenir (Realtime aynı değeri sonra yeniden getirir).
  const applyCustomer = useCallback((threadId: string, id: string | null, ref?: CustomerRef) => {
    if (id && ref) setCustomers((c) => ({ ...c, [id]: ref }));
    setCurrent((c) => (c && c.id === threadId ? { ...c, customer_id: id } : c));
    setThreads((l) => l.map((t) => (t.id === threadId ? { ...t, customer_id: id } : t)));
  }, []);

  const linkCustomer = useCallback(
    async (threadId: string, id: string, fullName: string | null): Promise<string | null> => {
      let res;
      try {
        res = await linkThreadCustomer(threadId, id);
      } catch {
        return SAVE_FAILED;
      }
      if (!res.ok) return res.error;
      applyCustomer(threadId, id, fullName ? { id, full_name: fullName } : undefined);
      setDialog(null);
      toast("Konuşma müşteriye bağlandı");
      return null;
    },
    [applyCustomer, toast],
  );

  const unlinkCustomer = async () => {
    const threadId = selectedRef.current;
    if (!threadId) return;
    let res;
    try {
      res = await unlinkThreadCustomer(threadId);
    } catch {
      toast(SAVE_FAILED, "error");
      return;
    }
    if (!res.ok) {
      toast(res.error, "error");
      return;
    }
    applyCustomer(threadId, null);
    toast("Bağlantı kaldırıldı");
  };

  return (
    <div className="msg-shell" data-view={selectedId ? "chat" : "list"} ref={shellRef}>
      <ThreadList
        threads={threads}
        selectedId={selectedId}
        now={now}
        filter={filter}
        search={search}
        loading={listLoading}
        hasMore={hasMoreThreads}
        error={listError}
        onFilter={setFilter}
        onSearch={setSearch}
        onSelect={select}
        onMore={() => void loadMoreThreads()}
      />
      {selectedId && current ? (
        <ChatPane
          thread={current}
          messages={messages}
          hasMore={hasMoreMessages}
          loading={msgLoading}
          loadingOlder={olderLoading}
          error={msgError}
          now={now}
          memberNames={memberNames}
          quickReplies={quickReplies}
          customer={customer}
          initialDraft={drafts.get(selectedId) ?? ""}
          onDraft={(text) => drafts.set(selectedId, text)}
          onLoadOlder={() => void loadOlder()}
          onSend={(text) => void send(text)}
          onRetry={(m) => void retry(m)}
          onBack={back}
          onAddCustomer={() => setDialog("add")}
          onLink={() => setDialog("link")}
          onUnlink={() => void unlinkCustomer()}
        />
      ) : (
        <section className="msg-chat msg-chat-empty" aria-label="Sohbet">
          {selectedId ? (
            <p className="msg-note">{msgError ?? "Yükleniyor"}</p>
          ) : (
            <EmptyState title="Bir konuşma seçin" icon={<IconChat />}>
              Soldaki listeden bir kişi seçince mesajlar burada açılır.
            </EmptyState>
          )}
        </section>
      )}
      {current ? (
        <>
          <AddCustomerDialog
            open={dialog === "add"}
            threadId={current.id}
            defaultName={current.full_name?.trim() ?? ""}
            suggestedPhone={suggestPhone(messages)}
            onClose={() => setDialog(null)}
            onDone={(c) => {
              applyCustomer(current.id, c.id, { id: c.id, full_name: c.fullName });
              setDialog(null);
              toast("Müşteri eklendi, randevu kaydedildi");
            }}
            onLinkExisting={(id) => linkCustomer(current.id, id, null)}
          />
          <LinkCustomerDialog
            open={dialog === "link"}
            onClose={() => setDialog(null)}
            onPick={(c) => linkCustomer(current.id, c.id, c.fullName)}
          />
        </>
      ) : null}
    </div>
  );
}
