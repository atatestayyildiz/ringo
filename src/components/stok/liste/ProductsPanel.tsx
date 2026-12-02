"use client";

import { useState, useTransition } from "react";
import { saveProductAction } from "@/app/(app)/stok/actions";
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
          <div className="sk-colhead sk-colhead-p" aria-hidden="true">
            <span>Marka ve model</span>
            <span>Kategori</span>
            <span>Durum</span>
          </div>
          <ul className="sk-list" aria-label="Stok kartları">
            {products.map((p) => (
              <li key={p.id}>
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
              </li>
            ))}
          </ul>
        </>
      )}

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
