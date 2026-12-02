"use client";

import { useState, useTransition } from "react";
import { deleteQuickReply, reorderQuickReplies, saveQuickReply } from "@/app/(app)/mesajlar/actions";
import a from "@/components/ayarlar/ayarlar.module.css";
import s from "@/components/profil/profil.module.css";
import { Button, Card, EmptyState, Input, Modal, Textarea, useToast } from "@/components/ui";
import { moveItem } from "./quick-replies";

export type QuickReplyRow = { id: string; title: string; body: string };

const TITLE_MAX = 60;
const BODY_MAX = 2000;
const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

/** Ayarlar > Hazır cevaplar (yalnız yönetici, yalnız Messenger bayrağı açıkken). */
export function QuickRepliesPanel({ initial }: { initial: QuickReplyRow[] }) {
  const toast = useToast();
  const [rows, setRows] = useState(initial);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<{ id: string | null; title: string; body: string } | null>(null);
  const [formError, setFormError] = useState<string | undefined>();
  const [deleting, setDeleting] = useState<QuickReplyRow | null>(null);

  const move = (i: number, dir: -1 | 1) => {
    const prev = rows;
    const next = moveItem(rows, i, i + dir);
    if (next === rows) return;
    setRows(next);
    start(async () => {
      let res;
      try {
        res = await reorderQuickReplies(next.map((r) => r.id));
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        setRows(prev);
        toast(res.error, "error");
      }
    });
  };

  const save = () => {
    if (!editing) return;
    const title = editing.title.trim();
    const body = editing.body.trim();
    if (!title || !body) {
      setFormError("Başlık ve metin boş olamaz.");
      return;
    }
    const target = editing;
    start(async () => {
      let res;
      try {
        res = await saveQuickReply(target.id, title, body);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      const savedId = res.id;
      setRows((l) =>
        target.id
          ? l.map((r) => (r.id === target.id ? { ...r, title, body } : r))
          : [...l, { id: savedId, title, body }],
      );
      toast(target.id ? "Hazır cevap güncellendi." : "Hazır cevap eklendi.");
      setEditing(null);
    });
  };

  const remove = () => {
    if (!deleting) return;
    const target = deleting;
    start(async () => {
      let res;
      try {
        res = await deleteQuickReply(target.id);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) {
        toast(res.error, "error");
        return;
      }
      setRows((l) => l.filter((r) => r.id !== target.id));
      setDeleting(null);
      toast("Hazır cevap silindi.");
    });
  };

  return (
    <Card>
      <h2>Hazır cevaplar</h2>
      <p className={s.sub}>
        Mesajlar ekranında yazma kutusundaki düğmeyle ya da / yazarak seçilir. Metne eklenir, göndermeden önce düzenlenebilir.
      </p>

      {rows.length === 0 ? (
        <EmptyState title="Hazır cevap yok">Sık kullandığınız cevapları ekleyin.</EmptyState>
      ) : (
        <ul className={a.list} aria-label="Hazır cevaplar">
          {rows.map((r, i) => (
            <li key={r.id} className={a.member}>
              <div className={a.memberTop}>
                <div className={a.who}>
                  <b>{r.title}</b>
                  <small style={{ whiteSpace: "pre-wrap" }}>{r.body}</small>
                </div>
                <div className={a.controls}>
                  <Button
                    size="sm"
                    variant="soft"
                    aria-label={`${r.title} yukarı taşı`}
                    disabled={pending || i === 0}
                    onClick={() => move(i, -1)}
                  >
                    Yukarı
                  </Button>
                  <Button
                    size="sm"
                    variant="soft"
                    aria-label={`${r.title} aşağı taşı`}
                    disabled={pending || i === rows.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    Aşağı
                  </Button>
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => {
                      setFormError(undefined);
                      setEditing({ id: r.id, title: r.title, body: r.body });
                    }}
                  >
                    Düzenle
                  </Button>
                  <Button size="sm" variant="soft" onClick={() => setDeleting(r)}>
                    Sil
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className={s.row}>
        <Button
          variant="brand"
          onClick={() => {
            setFormError(undefined);
            setEditing({ id: null, title: "", body: "" });
          }}
        >
          Hazır cevap ekle
        </Button>
      </div>

      <Modal
        open={editing !== null}
        onClose={() => (pending ? undefined : setEditing(null))}
        title={editing?.id ? "Hazır cevabı düzenle" : "Hazır cevap ekle"}
      >
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Input
              label="Başlık"
              value={editing.title}
              maxLength={TITLE_MAX}
              data-autofocus=""
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
            <Textarea
              label="Metin"
              value={editing.body}
              maxLength={BODY_MAX}
              rows={5}
              onChange={(e) => setEditing({ ...editing, body: e.target.value })}
            />
            {formError ? (
              <div className="form-error" role="alert">
                {formError}
              </div>
            ) : null}
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setEditing(null)} disabled={pending}>
                Vazgeç
              </Button>
              <Button type="submit" variant="brand" disabled={pending}>
                Kaydet
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={deleting !== null} onClose={() => (pending ? undefined : setDeleting(null))} title="Hazır cevap silinsin mi?">
        <p>&ldquo;{deleting?.title}&rdquo; kalıcı olarak silinir. Bu işlem geri alınamaz.</p>
        <div className="modal-foot">
          <Button variant="soft" onClick={() => setDeleting(null)} disabled={pending}>
            Vazgeç
          </Button>
          <Button variant="brand" onClick={remove} disabled={pending}>
            Sil
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
