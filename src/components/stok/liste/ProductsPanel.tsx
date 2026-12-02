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
  q,
  brandF,
  statusF,
}: {
  products: ProductRow[];
  categories: CategoryRow[];
  fields: FieldDef[];
  defaultCategoryId: string;
  q: string;
  brandF: string;
  statusF: "" | "active" | "passive";
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string | undefined>();
  const [attrErrors, setAttrErrors] = useState<Record<string, string>>({});
  const [pageNo, setPageNo] = useState(1);
  const [toDelete, setToDelete] = useState<ProductRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | undefined>();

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
    <div className="sl-products">
      <div className="sl-bar">
        <p className="sl-count">
          <b>{filtered.length}</b> kart <span>Alış ve satışta bu kartlardan seçilir.</span>
        </p>
        <Button variant="brand" size="sm" onClick={openNew} disabled={activeCats.length === 0}>
          Stok kartı ekle
        </Button>
      </div>

      {products.length === 0 ? (
        <div className="stk-empty">Henüz stok kartı yok.</div>
      ) : filtered.length === 0 ? (
        <div className="stk-empty">Süzgece uyan stok kartı yok.</div>
      ) : (
        <>
          <div className="stk-scroll">
            <table className="stk-table sl-table sl-cards" aria-label="Stok kartları">
              <thead>
                <tr>
                  <th>Marka</th>
                  <th>Model</th>
                  <th className="sl-hide-m">Kategori</th>
                  <th>Durum</th>
                  <th aria-label="İşlem" />
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} data-clickable="true" onClick={() => openEdit(p)}>
                    <td className="sl-name">
                      <b>{p.brand}</b>
                    </td>
                    <td>{p.model}</td>
                    <td className="sl-hide-m">{catName.get(p.category_id) ?? "-"}</td>
                    <td>
                      <span className="st" data-s={p.is_active ? "done" : "wait"}>
                        {p.is_active ? "Aktif" : "Pasif"}
                      </span>
                    </td>
                    <td className="num sl-acts">
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        aria-label={`${p.brand} ${p.model} kartını düzenle`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(p);
                        }}
                      >
                        Düzenle
                      </button>{" "}
                      <button
                        type="button"
                        className="btn btn-soft btn-sm sk-del"
                        aria-label={`${p.brand} ${p.model} kartını sil`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteError(undefined);
                          setToDelete(p);
                        }}
                      >
                        Sil
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className="sl-pager" aria-label="Kart sayfaları">
            <span>
              {filtered.length} kart, sayfa {curPage} / {pageCount}
            </span>
            {pageCount > 1 ? (
              <span className="sl-pager-links">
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
