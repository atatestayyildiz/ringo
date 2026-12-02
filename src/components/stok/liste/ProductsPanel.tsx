"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteProductAction, saveProductAction } from "@/app/(app)/stok/actions";
import { AttrFields } from "@/components/stok/AttrFields";
import { Button, Input, Modal, Select, Switch, useToast } from "@/components/ui";
import { missingRequired, toAttrValues, type AttrValues, type FieldDef } from "@/lib/stok/attrs";
import type { CategoryRow, ProductRow } from "./types";
import "./liste.css";

type Draft = {
  id: string | null;
  category_id: string;
  brand: string;
  model: string;
  attrs: AttrValues;
  is_active: boolean;
};

const PAGE_SIZE = 50;
const tr = (v: string) => v.toLocaleLowerCase("tr").trim();

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

/** Stok kartları: marka/model listesi ve ekle/düzenle formu (stock_save_product). */
export function ProductsPanel({
  products,
  categories,
  fields,
  defaultCategoryId,
}: {
  products: ProductRow[];
  categories: CategoryRow[];
  fields: FieldDef[];
  defaultCategoryId: string;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | undefined>();
  const [attrErrors, setAttrErrors] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [brandF, setBrandF] = useState("");
  const [statusF, setStatusF] = useState<"" | "active" | "passive">("");
  const [pageNo, setPageNo] = useState(1);
  const [toDelete, setToDelete] = useState<ProductRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>();

  const brands = useMemo(
    () => [...new Set(products.map((p) => p.brand))].sort((a, b) => a.localeCompare(b, "tr")),
    [products],
  );
  const filtered = useMemo(() => {
    const term = tr(q);
    return products.filter(
      (p) =>
        (!brandF || p.brand === brandF) &&
        (statusF === "" || p.is_active === (statusF === "active")) &&
        (!term || tr(`${p.brand} ${p.model}`).includes(term)),
    );
  }, [products, q, brandF, statusF]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const curPage = Math.min(pageNo, pageCount);
  const shown = filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);
  const resetPage = () => setPageNo(1);

  const confirmDelete = () => {
    if (!toDelete) return;
    const p = toDelete;
    start(async () => {
      let res;
      try {
        res = await deleteProductAction(p.id);
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) return setDeleteError(res.error);
      toast("Stok kartı silindi.");
      setToDelete(null);
    });
  };

  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const activeCats = categories.filter((c) => c.is_active);

  const openNew = () => {
    setFormError(undefined);
    setAttrErrors({});
    setDraft({ id: null, category_id: defaultCategoryId, brand: "", model: "", attrs: {}, is_active: true });
  };
  const openEdit = (p: ProductRow) => {
    setFormError(undefined);
    setAttrErrors({});
    setDraft({
      id: p.id,
      category_id: p.category_id,
      brand: p.brand,
      model: p.model,
      attrs: toAttrValues(p.attrs),
      is_active: p.is_active,
    });
  };

  const catFields = draft ? fields.filter((f) => f.category_id === draft.category_id) : [];

  const save = () => {
    if (!draft) return;
    if (!draft.category_id) return setFormError("Kategori seçin.");
    if (!draft.brand.trim() || !draft.model.trim()) return setFormError("Marka ve model boş olamaz.");
    const missing = missingRequired(catFields, "product", draft.attrs);
    if (missing.length) {
      setAttrErrors(Object.fromEntries(missing.map((k) => [k, "Bu alan zorunlu."])));
      return setFormError("Zorunlu alanları doldurun.");
    }
    setFormError(undefined);
    setAttrErrors({});
    const d = draft;
    start(async () => {
      let res;
      try {
        res = await saveProductAction({
          id: d.id,
          category_id: d.category_id,
          brand: d.brand,
          model: d.model,
          attrs: d.attrs,
          is_active: d.id ? d.is_active : undefined,
        });
      } catch {
        res = { ok: false as const, error: FAILED };
      }
      if (!res.ok) return setFormError(res.error);
      toast(d.id ? "Stok kartı güncellendi." : "Stok kartı eklendi.");
      setDraft(null);
    });
  };

  // Düzenlenen kartın kategorisi pasifse seçenekte yine görünsün.
  const pickable = draft
    ? categories.filter((c) => c.is_active || c.id === draft.category_id)
    : activeCats;

  return (
    <div className="sk-products">
      <div className="sk-toolbar">
        <p className="sk-muted">Marka ve model kartları. Alış ve satışta bu kartlardan seçilir.</p>
        <Button variant="brand" onClick={openNew} disabled={activeCats.length === 0}>
          Stok kartı ekle
        </Button>
      </div>

      {products.length === 0 ? (
        <div className="sk-empty-line">Henüz stok kartı yok.</div>
      ) : (
        <>
          <div className="sk-filters">
            <input
              className="input sk-filter-q"
              type="search"
              value={q}
              placeholder="Marka veya model ara"
              aria-label="Marka veya model ara"
              onChange={(e) => {
                setQ(e.target.value);
                resetPage();
              }}
            />
            <select
              className="input"
              value={brandF}
              aria-label="Marka süzgeci"
              onChange={(e) => {
                setBrandF(e.target.value);
                resetPage();
              }}
            >
              <option value="">Tüm markalar</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={statusF}
              aria-label="Durum süzgeci"
              onChange={(e) => {
                setStatusF(e.target.value as "" | "active" | "passive");
                resetPage();
              }}
            >
              <option value="">Aktif ve pasif</option>
              <option value="active">Yalnız aktif</option>
              <option value="passive">Yalnız pasif</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="sk-empty-line">Süzgece uyan stok kartı yok.</div>
          ) : (
            <>
              <div className="sk-colhead sk-colhead-p" aria-hidden="true">
                <span>Marka ve model</span>
                <span>Kategori</span>
                <span>Durum</span>
                <span />
              </div>
              <ul className="sk-list" aria-label="Stok kartları">
                {shown.map((p) => (
                  <li key={p.id} className="sk-li-p">
                    <button type="button" className="sk-row sk-row-p" onClick={() => openEdit(p)}>
                      <span className="sk-main">
                        <b>
                          {p.brand} {p.model}
                        </b>
                      </span>
                      <span className="sk-cell">
                        <small>Kategori</small>
                        {catName.get(p.category_id) ?? "-"}
                      </span>
                      <span className="sk-cell">
                        <span className="st" data-s={p.is_active ? "done" : "wait"}>
                          {p.is_active ? "Aktif" : "Pasif"}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm sk-del"
                      aria-label={`${p.brand} ${p.model} kartını sil`}
                      onClick={() => {
                        setDeleteError(undefined);
                        setToDelete(p);
                      }}
                    >
                      Sil
                    </button>
                  </li>
                ))}
              </ul>
              <nav className="sk-pager" aria-label="Kart sayfaları">
                <span>
                  {filtered.length} kart, sayfa {curPage} / {pageCount}
                </span>
                {pageCount > 1 ? (
                  <span className="sk-pager-links">
                    <Button variant="soft" size="sm" disabled={curPage <= 1} onClick={() => setPageNo(curPage - 1)}>
                      Önceki
                    </Button>
                    <Button variant="soft" size="sm" disabled={curPage >= pageCount} onClick={() => setPageNo(curPage + 1)}>
                      Sonraki
                    </Button>
                  </span>
                ) : null}
              </nav>
            </>
          )}
        </>
      )}

      <Modal open={toDelete !== null} onClose={() => (pending ? undefined : setToDelete(null))} title="Stok kartını sil">
        {toDelete ? (
          <div className="sk-form">
            <p>
              {toDelete.brand} {toDelete.model} kartı silinsin mi? Bu işlem geri alınamaz.
            </p>
            {deleteError ? (
              <div className="form-error" role="alert">
                {deleteError}
              </div>
            ) : null}
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setToDelete(null)} disabled={pending}>
                Vazgeç
              </Button>
              <button type="button" className="btn sk-danger-btn" onClick={confirmDelete} disabled={pending}>
                Sil
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={draft !== null}
        onClose={() => (pending ? undefined : setDraft(null))}
        title={draft?.id ? "Stok kartını düzenle" : "Stok kartı ekle"}
      >
        {draft ? (
          <form
            className="sk-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Select
              label="Kategori"
              value={draft.category_id}
              onChange={(e) => {
                setAttrErrors({});
                setDraft({ ...draft, category_id: e.target.value, attrs: {} });
              }}
            >
              {pickable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Input
              label="Marka"
              value={draft.brand}
              maxLength={60}
              data-autofocus=""
              onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
            />
            <Input
              label="Model"
              value={draft.model}
              maxLength={100}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            />
            <AttrFields
              fields={catFields}
              level="product"
              idPrefix="kart"
              value={draft.attrs}
              errors={attrErrors}
              onChange={(attrs) => setDraft({ ...draft, attrs })}
            />
            {draft.id ? (
              <Switch
                label="Aktif"
                checked={draft.is_active}
                onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
              />
            ) : null}
            {formError ? (
              <div className="form-error" role="alert">
                {formError}
              </div>
            ) : null}
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setDraft(null)} disabled={pending}>
                Vazgeç
              </Button>
              <Button type="submit" variant="brand" disabled={pending}>
                Kaydet
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
