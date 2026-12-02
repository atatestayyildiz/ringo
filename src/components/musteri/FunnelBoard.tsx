"use client";

import { OperatorLogo } from "@/components/ui/OperatorLogo";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  Avatar,
  Card,
  EmptyState,
  SelectBase,
  useToast,
} from "@/components/ui";
import { IconFunnel } from "@/components/icons";
import { appointmentBadge, compareAppointments } from "@/lib/appointment";
import { formatDate, formatPhone } from "@/lib/format";
import { ChangeAppointmentDialog } from "./AppointmentDialog";
import { createClient } from "@/lib/supabase/client";
import {
  LEGACY_STAGES,
  MAIN_STAGES,
  memberName,
  shareOf,
  STAGE_LABEL,
  type Customer,
  type MemberLite,
} from "./shared";
import "./musteri.css";
import { toUserMessage } from "@/lib/errors";
import Link from "next/link";
import { adjustCounts, stageLimit, type StageCounts } from "./funnel-counts";

const APPT_OPTION = "__appointment";
/** Sütunda bir seferde gösterilen kart sayısı */
const PAGE = 30;
/** Bu sayıdan çok kartı olan sütunda arama kutusu çıkar */
const SEARCH_FROM = 12;


const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

const reducedQuery = "(prefers-reduced-motion: reduce)";
function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(reducedQuery);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(reducedQuery).matches,
    () => false,
  );
}

export function FunnelBoard({
  customers,
  counts: serverCounts,
  members,
  day = null,
}: {
  customers: Customer[];
  /** Aşama başına gerçek adet (DB sayımı); yüklenen satır sayısından büyük olabilir */
  counts: StageCounts;
  /** Randevu günü süzgeci (YYYY-MM-DD); null ise tüm huni */
  day?: string | null;
  members: MemberLite[];
}) {
  const router = useRouter();
  const toast = useToast();
  const reduced = useReducedMotion();
  const [foldOpen, setFoldOpen] = useState(false);
  // İyimser taşıma: yalnız aynı sunucu verisi (customers) için geçerli; yenilenince düşer.
  const [moved, setMoved] = useState<{ base: Customer[]; map: Record<string, string> }>({
    base: customers,
    map: {},
  });
  const [pending, setPending] = useState<Record<string, true>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [apptFor, setApptFor] = useState<Customer | null>(null);
  // Aynı anda yalnız bir kart açık
  const [openId, setOpenId] = useState<string | null>(null);
  const toggleOpen = (id: string) => setOpenId((o) => (o === id ? null : id));

  const overrides = moved.base === customers ? moved.map : {};
  const effective = (() => {
    if (Object.keys(overrides).length === 0) return customers;
    const first: Customer[] = [];
    const rest: Customer[] = [];
    for (const c of customers) {
      const o = overrides[c.id];
      if (o)
        first.push({
          ...c,
          pipeline_stage: o,
          // DB, Randevu aşamasına geçişte zamanı "belli değil" yapar
          ...(o === "appointment" && c.pipeline_stage !== "appointment"
            ? { appointment_day: null, appointment_time: null }
            : {}),
        });
      else rest.push(c);
    }
    return [...first, ...rest];
  })();
  const counts = adjustCounts(serverCounts, customers, overrides);
  const countOf = (stage: string) => counts[stage] ?? 0;
  const by = (stage: string) => {
    const list = effective.filter((c) => c.pipeline_stage === stage);
    return stage === "appointment" ? list.sort(compareAppointments) : list;
  };
  const active = activeId
    ? (effective.find((c) => c.id === activeId) ?? null)
    : null;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );

  const move = async (c: Customer, stage: string) => {
    const current = overrides[c.id] ?? c.pipeline_stage;
    if (!stage || stage === current || pending[c.id]) return;
    setMoved((m) => ({
      base: customers,
      map: { ...(m.base === customers ? m.map : {}), [c.id]: stage },
    }));
    setPending((p) => ({ ...p, [c.id]: true }));
    const { error } = await createClient().rpc("set_pipeline_stage", {
      p_customer: c.id,
      p_stage: stage,
    });
    setPending((p) => {
      const n = { ...p };
      delete n[c.id];
      return n;
    });
    if (error) {
      setMoved((m) => {
        const map = { ...m.map };
        delete map[c.id];
        return { ...m, map };
      });
      toast(toUserMessage(error), "error");
      return;
    }
    toast(`${c.full_name}: ${STAGE_LABEL[stage]}`);
    router.refresh();
  };

  const onMenu = (c: Customer, value: string) => {
    if (value === APPT_OPTION) setApptFor(c);
    else void move(c, value);
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const c = effective.find((x) => x.id === e.active.id);
    const stage = e.over ? String(e.over.id) : null;
    if (c && stage && (MAIN_STAGES as readonly string[]).includes(stage))
      void move(c, stage);
  };

  const nameOf = (id: unknown) =>
    effective.find((c) => c.id === id)?.full_name ?? "Kart";
  const stageOf = (id: unknown) => (id ? (STAGE_LABEL[String(id)] ?? "") : "");
  const announcements: Announcements = {
    onDragStart: ({ active }) => `${nameOf(active.id)} tutuldu.`,
    onDragOver: ({ active, over }) =>
      over ? `${nameOf(active.id)}, ${stageOf(over.id)} üzerinde.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)}, ${stageOf(over.id)} aşamasına bırakıldı.`
        : `${nameOf(active.id)} bırakıldı.`,
    onDragCancel: ({ active }) => `${nameOf(active.id)} taşıma iptal edildi.`,
  };

  const grandTotal = [...MAIN_STAGES, ...LEGACY_STAGES].reduce((n, s) => n + countOf(s), 0);

  if (grandTotal === 0 && day) {
    return (
      <Card>
        <EmptyState title="Bu günde randevu yok" icon={<IconFunnel />}>
          {formatDate(day)} tarihine randevusu olan müşteri bulunamadı. Başka bir gün seçin ya da Tümü ile tüm huniyi görün.
        </EmptyState>
      </Card>
    );
  }

  if (grandTotal === 0) {
    return (
      <Card>
        <EmptyState title="Huni boş" icon={<IconFunnel />}>
          Randevu alınan müşteriler burada aşamalara göre görünür. Müşteri
          detayından veya aramada &quot;Dükkana gelecek&quot; seçerek başlatın.
        </EmptyState>
      </Card>
    );
  }

  const mainTotal = MAIN_STAGES.reduce((n, s) => n + countOf(s), 0);
  const legacyCount = LEGACY_STAGES.reduce((n, s) => n + countOf(s), 0);

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "Kartı fareyle veya basılı tutarak sürükleyebilirsiniz. Klavye için Aşamayı değiştir menüsünü kullanın.",
        },
      }}
    >
      <div
        className="mu-board"
        role="list"
        aria-label="Huni aşamaları"
        data-dragging={active ? "" : undefined}
      >
        {MAIN_STAGES.map((stage) => {
          const list = by(stage);
          return (
            <Column key={stage} stage={stage} role="listitem">
              <div className="mu-col-head">
                <b>{STAGE_LABEL[stage]}</b>
                <span className="count">{countOf(stage)}</span>
              </div>
              {mainTotal > 0 ? (
                <div
                  className="mu-conv"
                  title="Bu sütundaki müşterilerin, ana sütunlardaki toplama oranı"
                >
                  {`Toplamın %${shareOf(countOf(stage), mainTotal)}`}
                </div>
              ) : null}
              <Cards
                stage={stage}
                total={countOf(stage)}
                list={list}
                members={members}
                busy={pending}
                activeId={activeId}
                openId={openId}
                onToggle={toggleOpen}
                onMove={onMenu}
              />
            </Column>
          );
        })}
      </div>

      {legacyCount > 0 ? (
        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            className="mu-fold-toggle"
            aria-expanded={foldOpen}
            aria-controls="mu-fold"
            onClick={() => setFoldOpen((o) => !o)}
          >
            <span>
              Eski aşamalar:{" "}
              {LEGACY_STAGES.filter((s) => countOf(s) > 0)
                .map((s) => `${STAGE_LABEL[s]} ${countOf(s)}`)
                .join(", ")}
            </span>
            <span aria-hidden="true">{foldOpen ? "Gizle" : "Göster"}</span>
          </button>
          {foldOpen ? (
            <div id="mu-fold" className="mu-fold-body">
              {LEGACY_STAGES.filter((s) => countOf(s) > 0).map((stage) => (
                <Column key={stage} stage={stage}>
                  <div className="mu-col-head">
                    <b>{STAGE_LABEL[stage]}</b>
                    <span className="count">{countOf(stage)}</span>
                  </div>
                  <Cards
                    stage={stage}
                    total={countOf(stage)}
                    list={by(stage)}
                    members={members}
                    busy={pending}
                    activeId={activeId}
                    openId={openId}
                    onToggle={toggleOpen}
                    onMove={onMenu}
                  />
                </Column>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <ChangeAppointmentDialog
        open={apptFor !== null}
        customerId={apptFor?.id ?? ""}
        initial={{ day: apptFor?.appointment_day ?? null, time: apptFor?.appointment_time ?? null }}
        onClose={() => setApptFor(null)}
        onDone={() => {
          setApptFor(null);
          router.refresh();
        }}
      />

      <DragOverlay dropAnimation={reduced ? null : undefined} zIndex={60}>
        {active ? (
          <article className="mu-card mu-card-overlay" data-card="">
            <CardHead c={active} />
          </article>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  stage,
  role,
  children,
}: {
  stage: string;
  role?: "listitem";
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section
      ref={setNodeRef}
      className="mu-col"
      role={role}
      aria-label={STAGE_LABEL[stage]}
      data-over={isOver ? "" : undefined}
    >
      {children}
    </section>
  );
}

function Cards({
  stage,
  total,
  list,
  members,
  busy,
  activeId,
  openId,
  onToggle,
  onMove,
}: {
  stage: string;
  /** Aşamadaki gerçek adet; list'ten büyükse sütun sonuna not eklenir */
  total: number;
  list: Customer[];
  members: MemberLite[];
  busy: Record<string, true>;
  activeId: string | null;
  openId: string | null;
  onToggle: (id: string) => void;
  onMove: (c: Customer, stage: string) => void;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  if (list.length === 0)
    return <div className="mu-empty-col">Bu aşamada müşteri yok</div>;
  const term = q.trim().toLocaleLowerCase("tr");
  const digits = term.replace(/\D/g, "");
  const shown = term
    ? list.filter(
        (c) =>
          c.full_name.toLocaleLowerCase("tr").includes(term) ||
          (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)),
      )
    : list;
  const visible = shown.slice(0, limit);
  const rest = shown.length - visible.length;
  return (
    <>
      {list.length > SEARCH_FROM ? (
        <input
          type="search"
          className="mu-col-search"
          placeholder="İsim veya telefon ara"
          aria-label="Bu sütunda ara"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(PAGE);
          }}
        />
      ) : null}
      <div className="mu-col-list">
      {term && shown.length === 0 ? (
        <div className="mu-empty-col">Eşleşen müşteri yok</div>
      ) : null}
      {visible.map((c) => (
        <FunnelCard
          key={c.id}
          c={c}
          members={members}
          busy={!!busy[c.id]}
          dragging={activeId === c.id}
          open={openId === c.id}
          onToggle={onToggle}
          onMove={onMove}
        />
      ))}
      {rest > 0 ? (
        <button
          type="button"
          className="mu-more"
          onClick={() => setLimit((l) => l + PAGE)}
        >
          Daha fazla göster ({rest} kaldı)
        </button>
      ) : null}
      {rest === 0 && !term && total > list.length ? (
        <p className="mu-col-note">
          Son {stageLimit(stage)} kayıt gösteriliyor.{" "}
          <Link href={`/musteriler?asama=${stage}`}>Tamamı Müşteriler listesinde.</Link>
        </p>
      ) : null}
      </div>
    </>
  );
}

function AppointmentPill({ c }: { c: Customer }) {
  const b = appointmentBadge(c.pipeline_stage, c.appointment_day, c.appointment_time);
  return (
    <span className="mu-ap-badge" data-overdue={b.overdue ? "" : undefined}>
      {b.text}
    </span>
  );
}

function CardHead({ c }: { c: Customer }) {
  return (
    <div className="mu-card-main">
      <Avatar name={c.full_name} />
      <span className="mu-card-id">
        <b>{c.full_name}</b>
        <span className="mu-card-sub">
          <span className="tel">{formatPhone(c.phone)}</span>
          {c.pipeline_stage === "appointment" ? <AppointmentPill c={c} /> : null}
        </span>
      </span>
    </div>
  );
}

function CardDetail({ c, members }: { c: Customer; members: MemberLite[] }) {
  const who = memberName(members, c.assigned_to);
  if (!c.operator && !who && !c.last_note) return null;
  return (
    <>
      <div className="meta">
        {c.operator ? <span><OperatorLogo operator={c.operator} /></span> : null}
        {who ? <span>{who}</span> : null}
      </div>
      {c.last_note ? <p className="quote">{c.last_note}</p> : null}
    </>
  );
}

function FunnelCard({
  c,
  members,
  busy,
  dragging,
  open,
  onToggle,
  onMove,
}: {
  c: Customer;
  members: MemberLite[];
  busy: boolean;
  dragging: boolean;
  open: boolean;
  onToggle: (id: string) => void;
  onMove: (c: Customer, stage: string) => void;
}) {
  // Yetki DB'de (_can_manage): mağazadaki tüm aktif kullanıcılar taşıyabilir.
  const canMove = true;
  const { setNodeRef, listeners } = useDraggable({
    id: c.id,
    disabled: !canMove || busy,
  });
  const detailId = `mu-card-${c.id}`;

  return (
    <article
      ref={setNodeRef}
      className="mu-card"
      data-card=""
      title={c.full_name}
      data-draggable={canMove ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      data-open={open ? "" : undefined}
      {...listeners}
    >
      <div
        className="mu-card-head"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        aria-label={`${c.full_name}, ${formatPhone(c.phone)}`}
        onClick={() => onToggle(c.id)}
        onKeyDown={(ev) => {
          if (ev.code === "Enter" || ev.code === "Space") {
            ev.preventDefault();
            onToggle(c.id);
          }
        }}
      >
        <CardHead c={c} />
      </div>
      {open ? (
        <div id={detailId} className="mu-card-detail">
          <CardDetail c={c} members={members} />
          {canMove ? (
            <SelectBase
              className="mu-move"
              aria-label={`${c.full_name} için aşamayı değiştir`}
              value=""
              disabled={busy}
              onChange={(e) => onMove(c, e.target.value)}
            >
              <option value="" hidden>Aşamayı değiştir</option>
              {c.pipeline_stage === "appointment" ? (
                <option value={APPT_OPTION}>Randevu zamanını değiştir</option>
              ) : null}
              {MAIN_STAGES.filter((s) => s !== c.pipeline_stage).map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABEL[s]}
                </option>
              ))}
            </SelectBase>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

