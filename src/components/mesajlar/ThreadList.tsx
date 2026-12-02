"use client";

import { Avatar } from "@/components/ui";
import { shortTime, snippetLine, threadName, type Thread, type ThreadFilter } from "./model";

const FILTERS: { value: ThreadFilter; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "unread", label: "Okunmamış" },
  { value: "nocustomer", label: "Müşteri olmayan" },
];

export function ThreadList({
  threads,
  selectedId,
  now,
  filter,
  search,
  loading,
  hasMore,
  error,
  onFilter,
  onSearch,
  onSelect,
  onMore,
}: {
  threads: Thread[];
  selectedId: string | null;
  now: number;
  filter: ThreadFilter;
  search: string;
  loading: boolean;
  hasMore: boolean;
  error: string | null;
  onFilter: (f: ThreadFilter) => void;
  onSearch: (s: string) => void;
  onSelect: (id: string) => void;
  onMore: () => void;
}) {
  return (
    <aside className="msg-list" aria-label="Konuşmalar">
      <div className="msg-list-head">
        <h1>Mesajlar</h1>
        <input
          type="search"
          className="msg-search"
          placeholder="Konuşma ara"
          aria-label="Konuşma ara"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          autoComplete="off"
        />
        <div className="msg-filters" role="group" aria-label="Süzgeç">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => onFilter(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="msg-list-scroll">
        {error ? <p className="msg-note msg-note-bad">{error}</p> : null}
        {threads.length === 0 && !loading && !error ? (
          <p className="msg-note">{search || filter !== "all" ? "Eşleşen konuşma yok." : "Henüz konuşma yok."}</p>
        ) : null}
        <ul>
          {threads.map((t) => {
            const unread = t.unread_count > 0;
            const name = threadName(t);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  className="msg-row"
                  data-active={t.id === selectedId ? "true" : undefined}
                  data-unread={unread ? "true" : undefined}
                  aria-current={t.id === selectedId ? "true" : undefined}
                  onClick={() => onSelect(t.id)}
                >
                  <Avatar name={name} size={48} />
                  <span className="msg-row-main">
                    <span className="msg-row-top">
                      <span className="msg-row-name">{name}</span>
                      <span className="msg-row-time">{shortTime(t.last_message_at, now)}</span>
                    </span>
                    <span className="msg-row-bottom">
                      <span className="msg-row-snip">{snippetLine(t)}</span>
                      {unread ? (
                        <span className="msg-dot" role="img" aria-label={`${t.unread_count} okunmamış mesaj`} />
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {hasMore ? (
          <button type="button" className="btn btn-soft btn-sm msg-more" disabled={loading} onClick={onMore}>
            {loading ? "Yükleniyor" : "Daha fazla"}
          </button>
        ) : null}
        {loading && threads.length === 0 ? <p className="msg-note">Yükleniyor</p> : null}
      </div>
    </aside>
  );
}
