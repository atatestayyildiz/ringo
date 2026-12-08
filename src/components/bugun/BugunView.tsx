"use client";

import { OperatorLogo } from "@/components/ui/OperatorLogo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { addNoteAction, claimNextAction, distributeDayAction, logCallAction } from "@/app/(app)/bugun/actions";
import { IconArrow, IconChat, IconClock, IconInfo } from "@/components/icons";
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { formatDayMonth, formatTime, relativeTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { CustomerSheet } from "@/components/musteri/CustomerSheet";
import { CUSTOMER_COLUMNS, type Customer, type MemberLite, type Viewer } from "@/components/musteri/shared";
import { AppointmentDialog, type AppointmentValue } from "@/components/musteri/AppointmentDialog";
import { CallbackDialog, ReasonDialog } from "./Dialogs";
import { FocusCard } from "./FocusCard";
import {
  firstName,
  groupByOrigin,
  isCallOpen,
  isDeferred,
  logText,
  MISSED_LABEL,
  ORIGIN_LABEL,
  toneOf,
  type BirthdayInfo,
  type ClaimInfo,
  type DistributionMode,
  type Item,
  type Origin,
  type Outcome,
  type PoolInfo,
  type RuleNumbers,
  type TeamRow,
  type Tone,
} from "./model";
import styles from "./bugun.module.css";

type Props = {
  greeting: string;
  firstName: string;
  dateLabel: string;
  todayKey: string;
  isManager: boolean;
  teamView: boolean;
  items: Item[];
  birthday: BirthdayInfo | null;
  /** Geciken cihaz talebi sayısı (mağaza geneli, herkese) */
  deviceOverdue: number;
  pool: PoolInfo;
  /** Kiracının dağıtım yöntemi */
  mode: DistributionMode;
  /** Serbest havuz kartı sayıları; yalnız free_pool modunda dolu */
  claim: ClaimInfo | null;
  rulesText: string;
  rules: RuleNumbers;
  team: TeamRow[] | null;
  /** Hatırlatma kartından gelen müşteri: odak kartında açılır */
  focusId?: string | null;
  /** Müşteri kartı (sağ panel) için */
  viewer: Viewer;
  sheetMembers: MemberLite[];
};

/** Müşteri adı ya da baş harfine tıklayınca kart açılır. inButton: bir düğmenin içindeyse iç içe düğme olmasın diye düz span. */
function CardLink({ onOpen, children, inButton = false }: { onOpen: () => void; children: React.ReactNode; inButton?: boolean }) {
  const label = "Müşteri kartını aç";
  if (inButton) {
    return (
      <span
        className={styles.cardLink}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        {children}
      </span>
    );
  }
  return (
    <span
      className={styles.cardLink}
      role="button"
      tabIndex={0}
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onOpen();
        }
      }}
    >
      {children}
    </span>
  );
}

const QUEUE_LIMIT = 6;

const LEGEND: [Tone, string][] = [
  ["wait", "Bekliyor"],
  ["retry", "Tekrar ara"],
  ["done", "Tamamlandı"],
  ["bad", "Uygun değil"],
  ["pool", "Havuza düştü"],
];

/** Sunucu cevabı gelmeden gösterilen geçici durum; kesin değer RPC dönüşüyle gelir. */
function provisional(outcome: Outcome): Item["status"] {
  if (outcome === "appointment" || outcome === "not_interested") return "done";
  if (outcome === "disqualified" || outcome === "wrong_number")
    return "disqualified";
  return "retry";
}

function defaultCursor(items: Item[]): string | null {
  return (
    (
      items.find((i) => i.status === "pending") ??
      items.find((i) => i.status === "retry") ??
      items[0]
    )?.id ?? null
  );
}

/** Sıradaki bekleyen müşteri (mevcuttan sonra, başa sararak); yoksa vakti gelmiş tekrar. */
function pickNext(items: Item[], fromId: string): string | null {
  const idx = items.findIndex((i) => i.id === fromId);
  const ordered = [
    ...items.slice(idx + 1),
    ...items.slice(0, Math.max(idx, 0)),
  ];
  const now = Date.now();
  return (
    ordered.find((i) => i.status === "pending")?.id ??
    ordered.find(
      (i) => i.status === "retry" && new Date(i.nextCallAt).getTime() <= now,
    )?.id ??
    null
  );
}

export function BugunView(props: Props) {
  const { isManager, teamView, rules, pool, birthday, team, mode, claim } = props;
  const toast = useToast();
  const router = useRouter();
  const [sheetCustomer, setSheetCustomer] = useState<Customer | null>(null);

  async function openCard(id: string) {
    const { data, error } = await createClient().from("customers").select(CUSTOMER_COLUMNS).eq("id", id).maybeSingle();
    if (error || !data) return toast("Müşteri kartı açılamadı.", "error");
    setSheetCustomer(data as Customer);
  }

  const { todayKey } = props;
  const activeOf = (l: Item[]) => l.filter((i) => !isDeferred(i, todayKey));
  const [prevItems, setPrevItems] = useState(props.items);
  const [allItems, setItems] = useState(props.items);
  const startCursor = (list: Item[]) =>
    props.focusId && list.some((i) => i.id === props.focusId)
      ? props.focusId
      : defaultCursor(list);
  const [curId, setCurId] = useState<string | null>(() =>
    startCursor(activeOf(props.items)),
  );
  const [prevFocus, setPrevFocus] = useState(props.focusId);
  if (props.focusId !== prevFocus) {
    setPrevFocus(props.focusId);
    if (props.focusId && activeOf(props.items).some((i) => i.id === props.focusId))
      setCurId(props.focusId);
  }
  const [showDeferred, setShowDeferred] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const slotsRef = useRef<HTMLDivElement>(null);
  const [distributing, setDistributing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [dialog, setDialog] = useState<{
    kind: "callback" | "reason" | "appointment";
    note: string;
  } | null>(null);

  // Sunucu verisi yenilenince (revalidatePath, Dağıt) yerel durumu ona eşitle
  if (props.items !== prevItems) {
    setPrevItems(props.items);
    setItems(props.items);
    const act = activeOf(props.items);
    if (curId === null || !act.some((i) => i.id === curId))
      setCurId(startCursor(act));
  }

  // Bugünden sonraya ertelenenler bugünün sayısından, çubuktan ve sıradan düşer
  const items = activeOf(allItems);
  const deferredItems = allItems
    .filter((i) => isDeferred(i, todayKey))
    .sort((a, b) => a.nextCallAt.localeCompare(b.nextCallAt));

  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState<Tone | null>(null);
  const [originFilter, setOriginFilter] = useState<Origin | null>(null);
  const focusRef = useRef<HTMLElement>(null);
  // Daralt/Genişlet: basılan düğme ekranda aynı yerde kalır, içerik onun altında değişir
  const anchorRef = useRef<{ el: HTMLElement; top: number } | null>(null);
  // Genişleyince kart yüksekliği kapalı haldeki değerde kalır, liste kart içinde kayar
  const [queueH, setQueueH] = useState<number | null>(null);

  // Mobilde gün şeridi tek satır kayar: seçili hap görünür alanın ortasına gelir (yalnız yatay, sayfa kaymaz)
  useEffect(() => {
    const box = slotsRef.current;
    const el = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !el || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [curId]);

  function toggleQueue(e: React.MouseEvent<HTMLButtonElement>) {
    const card = e.currentTarget.closest<HTMLElement>("[data-queue-card]");
    setQueueH(!showAll && card ? Math.round(card.getBoundingClientRect().height) : null);
    anchorRef.current = {
      el: e.currentTarget,
      top: e.currentTarget.getBoundingClientRect().top,
    };
    setShowAll((v) => !v);
  }

  useLayoutEffect(() => {
    const a = anchorRef.current;
    anchorRef.current = null;
    if (!a || !a.el.isConnected) return;
    const delta = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
  }, [showAll]);

  const curFallback = items.some((i) => i.id === curId)
    ? curId
    : defaultCursor(items);
  const cur = items.find((i) => i.id === curFallback) ?? null;
  const count = (t: Tone) => items.filter((i) => toneOf(i.status) === t).length;
  const left = count("wait");
  const finished = count("done") + count("bad") + count("pool");

  async function submit(
    item: Item,
    outcome: Outcome,
    note: string,
    callbackAt?: Date,
    appointment?: AppointmentValue,
  ) {
    // Aynı render içindeki çift dokunuşu engelle (state kapanışı henüz güncellenmemiş olabilir)
    if (busyRef.current || !isCallOpen(item.status)) return;
    busyRef.current = true;
    const snapshot = allItems;
    const trimmed = note.trim();
    const after = allItems.map((x) =>
      x.id === item.id
        ? {
            ...x,
            status: provisional(outcome),
            log: [...x.log, { outcome, note: trimmed || null }].slice(-3),
          }
        : x,
    );
    setBusy(true);
    setItems(after);
    const next = pickNext(activeOf(after), item.id);
    setCurId(next ?? item.id);
    setNonce((n) => n + 1);
    const rect = focusRef.current?.getBoundingClientRect();
    if (rect && (rect.top < 0 || rect.top > window.innerHeight * 0.6)) {
      focusRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }

    const res = await logCallAction(
      item.id,
      outcome,
      trimmed || null,
      callbackAt ? callbackAt.toISOString() : null,
      appointment?.day ?? null,
      appointment?.time ?? null,
    );
    busyRef.current = false;
    setBusy(false);
    if (!res.ok) {
      setItems(snapshot);
      setCurId(item.id);
      setNonce((n) => n + 1);
      toast(res.error, "error");
      return;
    }
    setItems((l) =>
      l.map((x) =>
        x.id === item.id
          ? {
              ...x,
              status: res.status,
              tries: res.attempts,
              nextCallAt: res.nextCallAt,
            }
          : x,
      ),
    );
    const who = firstName(item.name);
    if (res.status === "pool") {
      toast(
        `${who} ${rules.maxAttempts} denemeyi doldurdu, ${rules.poolWaitDays} gün sonra listeye döner.`,
      );
    } else if (res.status === "unreachable") {
      toast(
        `${who} için ${rules.maxRounds} tur denendi, ulaşılamadı olarak kapandı.`,
      );
    } else if (outcome === "callback") {
      toast(`Kaydedildi. ${who} ${relativeTime(res.nextCallAt)} aranacak.`);
    } else if (res.status === "retry") {
      toast(
        `Kaydedildi. ${who} tekrar listesinde (${res.attempts}/${rules.maxAttempts} deneme).`,
      );
    } else {
      toast("Kaydedildi");
    }
  }

  async function addNote(item: Item, note: string): Promise<boolean> {
    const res = await addNoteAction(item.id, note);
    if (!res.ok) {
      toast(res.error, "error");
      return false;
    }
    setItems((l) =>
      l.map((x) => (x.id === item.id ? { ...x, log: [...x.log, { outcome: "note", note }] } : x)),
    );
    toast("Not kaydedildi");
    return true;
  }

  function pick(outcome: Outcome, note: string) {
    if (!cur || busy || busyRef.current || !isCallOpen(cur.status)) return;
    if (outcome === "callback") return setDialog({ kind: "callback", note });
    if (outcome === "appointment") return setDialog({ kind: "appointment", note });
    if (outcome === "disqualified" && !note.trim())
      return setDialog({ kind: "reason", note });
    void submit(cur, outcome, note);
  }

  async function distribute() {
    setDistributing(true);
    const res = await distributeDayAction();
    setDistributing(false);
    if (!res.ok) return toast(res.error, "error");
    toast(
      res.count > 0
        ? `${res.count} müşteri dağıtıldı.`
        : "Dağıtılacak yeni müşteri yok.",
    );
  }

  async function claimNext() {
    if (claiming) return;
    setClaiming(true);
    const res = await claimNextAction();
    setClaiming(false);
    if (!res.ok) return toast(res.error, "error");
    if (res.id === null) return toast("Şu an sırada bekleyen müşteri yok.");
    toast(`${res.name} listene eklendi.`);
    router.replace(`/bugun?m=${res.id}`, { scroll: false });
  }

  const showClaim = mode === "free_pool" && claim !== null;
  const atLimit = claim !== null && claim.open >= claim.limit;

  const matches = (i: Item) => filter === null || toneOf(i.status) === filter;
  const retryItems = items.filter((i) => i.status === "retry");
  // Sıra kaynağa göre gruplanır (yeni, havuzdan dönen, geciken, geçmiş dönem); grup içinde duruma göre.
  // items sırası değişmez: gün şeridi numaraları ve sonraki müşteri seçimi ona bağlı.
  const queue = groupByOrigin(
    items.filter((i) => matches(i) && (originFilter === null || i.origin === originFilter)).sort((a, b) => {
      const r = (i: Item) =>
        i.status === "pending" ? 0 : i.status === "retry" ? 1 : 2;
      return r(a) - r(b);
    }),
  ).flatMap((g) => g.items);
  const origins = groupByOrigin(items);
  const grouped = origins.length > 1;
  const visibleQueue = showAll ? queue : queue.slice(0, QUEUE_LIMIT);

  const title = teamView ? (
    <>
      Ekip bugün <em>{items.length}</em> kişiyi
      <br />
      arayacak.
    </>
  ) : left > 0 || items.length === 0 ? (
    <>
      Bugün <em>{left}</em> kişi
      <br />
      seni bekliyor.
    </>
  ) : (
    <>
      Liste <em>tamam.</em>
      <br />
      Eline sağlık.
    </>
  );

  // Liste boşken yönetici ekranında Havuz kartı Dağıtım kartının üstüne taşınır (sol sütun boş kalmasın)
  const emptyMgr = items.length === 0 && isManager && Boolean(team);
  const poolCard = (
    <div className={`${styles.stack} ${styles.poolStack}`}>
      <Card>
        <h2>
          Havuz
          <Link prefetch={false}
            href="/havuz"
            className={styles.open}
            aria-label="Havuzu aç"
          >
            <IconArrow />
          </Link>
        </h2>
        <div className={styles.poolBig}>
          <b data-testid="pool-count">{pool.count}</b>
          <span>kişi bekliyor</span>
        </div>
        <p className={styles.empty}>
          {pool.count === 0 || pool.nearestDays === null ? (
            "Havuz şu an boş."
          ) : (
            <>
              En yakın dönüş{" "}
              <b>
                {pool.nearestDays === 0
                  ? "bugün"
                  : `${pool.nearestDays} gün sonra`}
              </b>
              .
              {pool.thisWeek > 0
                ? ` ${pool.thisWeek} kişi bu hafta listeye geri çıkacak.`
                : ""}
            </>
          )}
        </p>
      </Card>
    </div>
  );

  return (
    <>
      <section className={styles.hero}>
        <p className={styles.hi}>
          {props.greeting}, {props.firstName}
        </p>
        <div className={styles.heroRow}>
          <h1 className={styles.title}>{title}</h1>
          <div className={styles.date}>
            <IconClock />
            <span>{props.dateLabel}</span>
          </div>
        </div>
        {items.length > 0 ? (
          <div className={styles.slotsWrap}>
            <div
              ref={slotsRef}
              className={styles.slots}
              role="group"
              aria-label="Bugünün listesi"
            >
              {items.map((c, i) => {
                const t = toneOf(c.status);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`${styles.slot}${c.id === curId ? ` ${styles.cur}` : ""}`}
                    data-s={t}
                    data-dim={matches(c) ? undefined : "true"}
                    aria-current={c.id === curId ? "true" : undefined}
                    aria-label={`${i + 1}. ${c.name}, ${statusLabel(c.status)}`}
                    title={`${c.name} · ${statusLabel(c.status)}`}
                    onClick={() => setCurId(c.id)}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div
              className={styles.legend}
              role="group"
              aria-label="Duruma göre filtrele"
            >
              <button
                type="button"
                className={styles.chip}
                aria-pressed={filter === null}
                onClick={() => setFilter(null)}
              >
                Hepsi <b>{items.length}</b>
              </button>
              {LEGEND.map(([t, label]) => {
                const n = count(t);
                return (
                  <button
                    key={t}
                    type="button"
                    className={styles.chip}
                    aria-pressed={filter === t}
                    disabled={n === 0 && filter !== t}
                    onClick={() => setFilter((f) => (f === t ? null : t))}
                  >
                    <i style={{ background: `var(--c-${t})` }} />
                    {label} <b>{n}</b>
                  </button>
                );
              })}
            </div>
            {teamView ? <DayProgress items={items} count={count} /> : null}
          </div>
        ) : null}
      </section>

      {items.length === 0 ? (
        <Card style={{ marginTop: 18 }}>
          <EmptyState title="Bugün listen boş.">
            {deferredItems.length > 0
              ? "Ertelenenler vakti gelince listeye döner."
              : mode === "free_pool"
                ? "Sıradaki müşteriyi alarak başla."
                : mode === "manual"
                  ? "Yönetici müşteri atayınca burada görünecek."
                  : "Yönetici dağıtım yapınca burada görünecek."}
          </EmptyState>
        </Card>
      ) : null}

      {showClaim && claim ? (
        <Card className={styles.claimCard} data-testid="claim-card">
          <div className={styles.claimText}>
            <h2>Sıradaki müşteriyi al</h2>
            <p>
              {claim.waiting > 0 ? (
                <>
                  Sırada <b>{claim.waiting}</b> müşteri bekliyor.
                </>
              ) : (
                "Şu an sırada bekleyen müşteri yok."
              )}{" "}
              {atLimit
                ? `Listende ${claim.open} açık müşteri var, sınır ${claim.limit}. Açmayan ve meşgul çıkanlar sayılmaz; bekleyenleri arayınca yenisini alabilirsin.`
                : `Açık müşterin ${claim.open} / ${claim.limit}.`}
            </p>
          </div>
          <Button
            variant="brand"
            onClick={claimNext}
            disabled={claiming || atLimit || claim.waiting === 0}
          >
            {claiming ? "Alınıyor" : "Sıradaki müşteriyi al"}
          </Button>
        </Card>
      ) : null}

      <div className={styles.grid}>
        <div className={styles.colMain}>
          {cur ? (
            <section
              className={`card ${styles.focus}`}
              aria-live="polite"
              ref={focusRef}
            >
              <FocusCard
                key={`${cur.id}:${nonce}`}
                item={cur}
                busy={busy}
                onPick={pick}
                onAddNote={(note) => addNote(cur, note)}
                onOpenCard={() => void openCard(cur.id)}
              />
            </section>
          ) : null}

          {items.length > 0 ? (
            <Card
              className={`${styles.queueCard}${showAll ? ` ${styles.queueOpen}` : ""}`}
              data-queue-card=""
              style={
                showAll && queueH
                  ? ({ "--qh": `${queueH}px` } as React.CSSProperties)
                  : undefined
              }
            >
              <div className={styles.qHead}>
                <div className={styles.qTitle}>
                  <h2>
                    Bugünün sırası
                    <span className={styles.headNote}>
                      {finished} / {items.length} bitti
                    </span>
                  </h2>
                  <div className={styles.originCounts} data-testid="origin-counts">
                    {origins.map((g) => (
                      <button
                        key={g.origin}
                        type="button"
                        data-origin={g.origin}
                        aria-pressed={originFilter === g.origin}
                        disabled={!grouped && originFilter === null}
                        onClick={() => setOriginFilter((o) => (o === g.origin ? null : g.origin))}
                      >
                        {ORIGIN_LABEL[g.origin]} <b>{g.items.length}</b>
                      </button>
                    ))}
                  </div>
                </div>
                {queue.length > QUEUE_LIMIT ? (
                  <button
                    type="button"
                    className={styles.qToggle}
                    aria-expanded={showAll}
                    onClick={toggleQueue}
                  >
                    {showAll ? "Daralt" : `Tümünü göster (${queue.length})`}
                  </button>
                ) : null}
              </div>
              {queue.length === 0 ? (
                <p className={styles.empty}>Bu durumda müşteri yok.</p>
              ) : null}
              <div className={styles.listWrap} data-testid="queue-list">
                {visibleQueue.map((x, idx) => (
                  <Fragment key={x.id}>
                  {grouped && (idx === 0 || visibleQueue[idx - 1].origin !== x.origin) ? (
                    <div className={styles.qGroup} data-origin={x.origin} role="presentation">
                      {ORIGIN_LABEL[x.origin]}
                      <b>{queue.filter((q) => q.origin === x.origin).length}</b>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className={`${styles.q}${x.id === curId ? ` ${styles.cur}` : ""}`}
                    onClick={() => {
                      setCurId(x.id);
                      focusRef.current?.scrollIntoView({
                        block: "start",
                        behavior: "smooth",
                      });
                    }}
                  >
                    <CardLink inButton onOpen={() => void openCard(x.id)}>
                      <Avatar name={x.name} size={42} radius={15} />
                    </CardLink>
                    <div className={styles.qT}>
                      <CardLink inButton onOpen={() => void openCard(x.id)}>
                        <b>{x.name}</b>
                      </CardLink>
                      <span>
                        {x.origin === "missed" ? <i className={styles.missedHap}>{MISSED_LABEL}</i> : null}
                        {x.operator ? <OperatorLogo operator={x.operator} /> : null}
                        {x.operator && (x.owner ?? x.appliedLabel) ? " · " : null}
                        {x.owner ?? x.appliedLabel}
                      </span>
                    </div>
                    <StatusBadge status={x.status} />
                  </button>
                  </Fragment>
                ))}
              </div>
              {queue.length > QUEUE_LIMIT ? (
                <button
                  type="button"
                  className={styles.more}
                  aria-expanded={showAll}
                  onClick={toggleQueue}
                >
                  {showAll
                    ? "Daha az göster"
                    : `Tümünü göster (${queue.length})`}
                </button>
              ) : null}
            </Card>
          ) : null}

          {deferredItems.length > 0 ? (
            <Card className={styles.deferredCard}>
              <button
                type="button"
                className={styles.deferredHead}
                aria-expanded={showDeferred}
                aria-controls="ertelendi-liste"
                onClick={() => setShowDeferred((v) => !v)}
              >
                <span>
                  Ertelendi
                  <span className={styles.headNote}> {deferredItems.length}</span>
                </span>
                <i className={styles.deferredCaret} aria-hidden />
              </button>
              {showDeferred ? (
                <div id="ertelendi-liste" className={styles.deferredList}>
                  {deferredItems.map((x) => (
                    <div className={styles.row} key={x.id}>
                      <CardLink onOpen={() => void openCard(x.id)}>
                        <Avatar name={x.name} size={40} radius={14} />
                      </CardLink>
                      <div className={styles.rowT}>
                        <CardLink onOpen={() => void openCard(x.id)}>
                          <b>{x.name}</b>
                        </CardLink>
                        <span>
                          Geri arama{" "}
                          {relativeTime(x.nextCallAt).startsWith("yarın")
                            ? relativeTime(x.nextCallAt)
                            : `${formatDayMonth(x.nextCallAt)} ${formatTime(x.nextCallAt)}`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          ) : null}

        </div>
        <div className={styles.colSide}>
          {items.length > 0 ? (
            <div className={`${styles.stack} ${styles.retryStack}`}>
              <Card>
                <h2>
                  Tekrar aranacaklar
                  <Link prefetch={false}
                    href="/musteriler"
                    className={styles.open}
                    aria-label="Tümünü aç"
                  >
                    <IconArrow />
                  </Link>
                </h2>
                {retryItems.length ? (
                  <div className={styles.retryList}>
                  {retryItems.map((x) => {
                    const last = x.log[x.log.length - 1];
                    const future = last?.outcome === "callback";
                    return (
                      <div className={styles.row} key={x.id}>
                        <CardLink onOpen={() => void openCard(x.id)}>
                          <Avatar name={x.name} size={40} radius={14} />
                        </CardLink>
                        <div className={styles.rowT}>
                          <CardLink onOpen={() => void openCard(x.id)}>
                            <b>{x.name}</b>
                          </CardLink>
                          <span>
                            {future
                              ? `Geri arama ${relativeTime(x.nextCallAt)}`
                              : last
                                ? logText(last)
                                : "Tekrar aranacak"}
                          </span>
                        </div>
                        <div
                          className={styles.tries}
                          title={`${x.tries}/${rules.maxAttempts} deneme`}
                        >
                          {Array.from({ length: rules.maxAttempts }, (_, i) => (
                            <i key={i} data-on={i < x.tries} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  </div>
                ) : (
                  <p className={styles.empty}>
                    Şu an tekrar aranacak kimse yok.
                  </p>
                )}
                <div className={styles.rule}>
                  <IconInfo />
                  <div>
                    {props.rulesText}
                    {isManager ? (
                      <>
                        {" "}
                        <Link prefetch={false} href="/ayarlar">Kuralları değiştir</Link>
                      </>
                    ) : null}
                  </div>
                </div>
              </Card>

              {birthday ? <BirthdayCard b={birthday} /> : null}
            </div>
          ) : null}

          {props.deviceOverdue > 0 ? <DeviceOverdueCard n={props.deviceOverdue} /> : null}

          {!emptyMgr ? poolCard : null}

        </div>
      </div>

      {isManager && team ? (
        <div className={styles.mgrRow}>
          <Card className={styles.teamCard}>
            <h2>
              Ekibin bugünkü ilerlemesi
              <span className={styles.headNote}>
                {team.reduce((s, t) => s + t.done, 0)} /{" "}
                {team.reduce((s, t) => s + t.assigned, 0)} bitti
              </span>
            </h2>
            {team.length ? (
              <div className={styles.teamGrid} data-testid="team-grid">
                {team.map((t) => (
                  <div className={styles.teamCell} key={t.memberId}>
                    <Avatar name={t.name} size={40} radius={14} />
                    <div className={styles.rowT}>
                      <b>{t.name}</b>
                      <div className={styles.mini}>
                        <i
                          style={{
                            width: `${t.assigned ? (t.done / t.assigned) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                    <span className={styles.teamCount}>
                      {t.done}/{t.assigned}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.empty}>Henüz atama yok.</p>
            )}
          </Card>
          <div className={styles.distCol}>
          <Card className={styles.distCard}>
            <h2>Dağıtım</h2>
                <div className={styles.distribute}>
                  {mode === "auto_even" ? (
                    <>
                      <p>
                        Bekleyen müşterileri bugünün listesine çalışanlar arasında
                        eşit dağıtır. Aynı gün tekrar çalıştırırsan yalnız yeni
                        gelenler eklenir.
                      </p>
                      <Button
                        variant="brand"
                        onClick={distribute}
                        disabled={distributing}
                      >
                        {distributing ? "Dağıtılıyor" : "Dağıt"}
                      </Button>
                    </>
                  ) : mode === "manual" ? (
                    <>
                      <p>
                        Elle dağıtım açık. Yeni müşterileri Müşteriler ekranında
                        seçip çalışana ata; atanan müşteri onun bugünkü listesine
                        düşer.
                      </p>
                      <ButtonLink variant="brand" href="/musteriler?atanan=yok">
                        Müşterileri ata
                      </ButtonLink>
                    </>
                  ) : (
                    <p>
                      Serbest havuz açık. Çalışanlar sıradaki müşteriyi kendileri
                      alır
                      {claim ? `, şu an sırada ${claim.waiting} müşteri var` : ""}.
                    </p>
                  )}
                </div>
          </Card>
          {emptyMgr ? poolCard : null}
          </div>
        </div>
      ) : null}

      <CallbackDialog
        open={dialog?.kind === "callback"}
        onClose={() => setDialog(null)}
        onConfirm={(at) => {
          const d = dialog;
          setDialog(null);
          if (cur && d) void submit(cur, "callback", d.note, at);
        }}
      />
      <AppointmentDialog
        open={dialog?.kind === "appointment"}
        onClose={() => setDialog(null)}
        onConfirm={(v) => {
          const d = dialog;
          setDialog(null);
          if (cur && d) void submit(cur, "appointment", d.note, undefined, v);
        }}
      />
      <ReasonDialog
        open={dialog?.kind === "reason"}
        onClose={() => setDialog(null)}
        onConfirm={(reason) => {
          setDialog(null);
          if (cur) void submit(cur, "disqualified", reason);
        }}
      />
      <CustomerSheet customer={sheetCustomer} members={props.sheetMembers} viewer={props.viewer} onClose={() => setSheetCustomer(null)} />
    </>
  );
}

const PROGRESS_PARTS: [Tone, string][] = [
  ["done", "Tamamlandı"],
  ["retry", "Tekrar ara"],
  ["bad", "Uygun değil"],
  ["pool", "Havuza düştü"],
];

/** Bugünün ilerleme çubuğu: toplam = %100, aranmış kısım durum renkleriyle bölünür, bekleyen nötr iz. */
function DayProgress({
  items,
  count,
}: {
  items: Item[];
  count: (t: Tone) => number;
}) {
  const total = items.length;
  const waiting = count("wait");
  const called = total - waiting;
  const pct = total ? Math.round((called / total) * 100) : 0;
  const parts = PROGRESS_PARTS.map(([t, label]) => ({ t, label, n: count(t) }));
  const summary = [
    `${called} / ${total} arandı, %${pct}`,
    ...parts.map((p) => `${p.label} ${p.n}`),
    `Bekliyor ${waiting}`,
  ].join(". ");
  return (
    <div className={styles.progress}>
      <div className={styles.progressHead}>
        <span>
          <b>{called}</b> / {total} arandı
        </span>
        <b className={styles.progressPct}>%{pct}</b>
      </div>
      <div className={styles.bar} role="img" aria-label={summary}>
        {parts.map((p) =>
          p.n > 0 ? (
            <i
              key={p.t}
              className={styles.seg}
              style={{ flexGrow: p.n, background: `var(--c-${p.t})` }}
            />
          ) : null,
        )}
        {waiting > 0 ? (
          <i
            className={`${styles.seg} ${styles.segWait}`}
            style={{ flexGrow: waiting }}
          />
        ) : null}
      </div>
    </div>
  );
}

function statusLabel(s: Item["status"]): string {
  return {
    pending: "Bekliyor",
    retry: "Tekrar ara",
    pool: "Havuzda",
    done: "Tamamlandı",
    unreachable: "Ulaşılamadı",
    disqualified: "Uygun değil",
  }[s];
}

function DeviceOverdueCard({ n }: { n: number }) {
  return (
    <Card className={styles.devLate} data-testid="bugun-cihaz-geciken">
      <h2>Geciken cihaz</h2>
      <div className={styles.bdayBig}>
        {n}
        <small>cihaz gecikti</small>
      </div>
      <p>Bayiden gelmesi beklenen süre doldu. Bayiyle görüşüp geldiyse kaydı kapatın.</p>
      <Link prefetch={false} className={`${styles.btn} ${styles.devLateBtn}`} href="/cihazlar?d=geciken">
        Gecikenleri aç
      </Link>
    </Card>
  );
}

function BirthdayCard({ b }: { b: BirthdayInfo }) {
  return (
    <Card className={styles.bday}>
      <h2>Doğum günü yaklaşıyor</h2>
      <div className={styles.bdayBig}>
        {b.daysLeft === 0 ? (
          "Bugün"
        ) : (
          <>
            {b.daysLeft}
            <small>gün kaldı</small>
          </>
        )}
      </div>
      <p>
        <b>{b.name}</b> · {b.dateLabel}
        {b.more > 0 ? ` ve ${b.more} kişi daha` : ""}
        <br />
        Ufak bir tebrik mesajı geri dönüşü güçlendirir.
      </p>
      {b.waHref ? (
        <a
          className={`${styles.btn} ${styles.bdayBtn}`}
          href={`${b.waHref}?text=${encodeURIComponent("Doğum gününüz kutlu olsun!")}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <IconChat />
          Mesajı hazırla
        </a>
      ) : null}
    </Card>
  );
}
