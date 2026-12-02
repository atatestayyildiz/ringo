"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  reorderCategoriesAction,
  reorderFieldsAction,
  saveCategoryAction,
  saveFieldAction,
} from "@/app/(app)/stok/ayarlar/actions";
import { StokHead } from "@/components/stok/StokHead";
import { MoveMenu } from "./MoveMenu";
import { Button, Chip, EmptyState, Input, Select, Switch, Textarea, useToast } from "@/components/ui";
import {
  FIELD_LEVEL_LABEL,
  FIELD_TYPE_LABEL,
  parseOptions,
  TRACKING_HINT,
  TRACKING_LABEL,
  type CategoryRow,
  type FieldRow,
} from "./shared";
import "./ayarlar.css";

const FAILED = "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.";

type CatForm = { id: string | null; name: string; tracking: CategoryRow["tracking"]; is_active: boolean };
type FieldForm = {
  id: string | null;
  label: string;
  type: FieldRow["type"];
  level: FieldRow["level"];
  optionsText: string;
  required: boolean;
  is_active: boolean;
};
type Fail = { ok: false; error: string };

function swap<T>(list: T[], i: number, j: number): T[] {
  if (j < 0 || j >= list.length) return list;
  const next = list.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

async function safe<T>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    return await fn();
  } catch {
    return { ok: false, error: FAILED };
  }
}

/** /stok/ayarlar: sol kategoriler, orta seçili kategori ve ek alanları, sağ düzenleme formu. Her kayıt sayfayı tazeler. */
export function StokAyarlar({
  categories,
  fields,
  productCounts,
}: {
  categories: CategoryRow[];
  fields: FieldRow[];
  productCounts: Record<string, number>;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [catForm, setCatForm] = useState<CatForm | null>(null); // sağ bölme: yeni kategori
  const [fieldForm, setFieldForm] = useState<FieldForm | null>(null); // sağ bölme: alan
  const [formError, setFormError] = useState<string | undefined>();
  const [catError, setCatError] = useState<string | undefined>();
  const paneRef = useRef<HTMLElement>(null);

  const selected = categories.find((c) => c.id === pickedId) ?? categories[0] ?? null;
  const catFields = selected ? fields.filter((f) => f.category_id === selected.id) : [];
  const productCount = selected ? (productCounts[selected.id] ?? 0) : 0;

  // Mobilde sağ bölme altta kalır; açılınca görünür yap
  useEffect(() => {
    if ((catForm || fieldForm) && window.matchMedia("(max-width: 1180px)").matches) {
      paneRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [catForm, fieldForm]);

  const moveCategory = (i: number, dir: -1 | 1) => {
    const next = swap(categories, i, i + dir);
    if (next === categories) return;
    start(async () => {
      const res = await safe(() => reorderCategoriesAction(next.map((c) => c.id)));
      if (!res.ok) toast(res.error, "error");
    });
  };

  const moveField = (i: number, dir: -1 | 1) => {
    if (!selected) return;
    const next = swap(catFields, i, i + dir);
    if (next === catFields) return;
    start(async () => {
      const res = await safe(() =>
        reorderFieldsAction(
          selected.id,
          next.map((f) => f.id),
        ),
      );
      if (!res.ok) toast(res.error, "error");
    });
  };

  const saveCategory = (f: CatForm, setErr: (m: string | undefined) => void, after?: () => void) => {
    if (!f.name.trim()) {
      setErr("Kategori adı boş olamaz.");
      return;
    }
    start(async () => {
      const res = await safe(() =>
        saveCategoryAction({ id: f.id ?? undefined, name: f.name, tracking: f.tracking, is_active: f.is_active }),
      );
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setErr(undefined);
      if (!f.id && res.id) setPickedId(res.id);
      toast(f.id ? "Kategori güncellendi." : "Kategori eklendi.");
      after?.();
    });
  };

  const saveField = () => {
    if (!fieldForm || !selected) return;
    const f = fieldForm;
    if (!f.label.trim()) {
      setFormError("Alan adı boş olamaz.");
      return;
    }
    const options = parseOptions(f.optionsText);
    if (f.type === "select" && options.length === 0) {
      setFormError("Seçim alanı için en az bir seçenek yazın.");
      return;
    }
    start(async () => {
      const res = await safe(() =>
        saveFieldAction({
          id: f.id ?? undefined,
          category_id: selected.id,
          label: f.label,
          type: f.type,
          level: f.level,
          options,
          required: f.required,
          is_active: f.is_active,
        }),
      );
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      toast(f.id ? "Alan güncellendi." : "Alan eklendi.");
      setFieldForm(null);
    });
  };

  const openNewCategory = () => {
    setFormError(undefined);
    setFieldForm(null);
    setCatForm({ id: null, name: "", tracking: "imei", is_active: true });
  };

  const openField = (f: FieldRow | null) => {
    setFormError(undefined);
    setCatForm(null);
    setFieldForm(
      f
        ? {
            id: f.id,
            label: f.label,
            type: f.type,
            level: f.level,
            optionsText: f.options.join("\n"),
            required: f.required,
            is_active: f.is_active,
          }
        : { id: null, label: "", type: "text", level: "product", optionsText: "", required: false, is_active: true },
    );
  };

  const pick = (id: string) => {
    setPickedId(id);
    setFieldForm(null);
    setFormError(undefined);
    setCatError(undefined);
  };

  return (
    <>
      <StokHead
        title="Stok ayarları"
        sub="Kategoriler ve ek alanlar"
        actions={
          <Button variant="brand" onClick={openNewCategory}>
            Kategori ekle
          </Button>
        }
      />
      <div className="stk-ws-3 ay-ws">
        <section className="stk-pane stk-fill" aria-label="Kategoriler">
          <h2 className="stk-pane-title">Kategoriler</h2>
          {categories.length === 0 ? (
            <EmptyState title="Kategori yok">Stoğa ürün girebilmek için önce bir kategori ekleyin.</EmptyState>
          ) : (
            <div className="stk-scroll">
              <ul className="ay-cats" aria-label="Kategoriler">
                {categories.map((c, i) => (
                  <li key={c.id} className={`ay-cat ${c.is_active ? "" : "ay-off"}`} data-selected={selected?.id === c.id}>
                    <button type="button" className="ay-cat-main" aria-pressed={selected?.id === c.id} onClick={() => pick(c.id)}>
                      <span className="ay-cat-name">{c.name}</span>
                      <span className="ay-cat-meta">
                        <Chip>{TRACKING_LABEL[c.tracking]}</Chip>
                        {productCounts[c.id] ? <small>{productCounts[c.id]} kart</small> : null}
                        {!c.is_active ? <Chip>Pasif</Chip> : null}
                      </span>
                    </button>
                    <span className="ay-move">
                      <button type="button" aria-label={`${c.name} yukarı taşı`} disabled={pending || i === 0} onClick={() => moveCategory(i, -1)}>
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`${c.name} aşağı taşı`}
                        disabled={pending || i === categories.length - 1}
                        onClick={() => moveCategory(i, 1)}
                      >
                        ↓
                      </button>
                    </span>
                    <MoveMenu
                      name={c.name}
                      canUp={!pending && i !== 0}
                      canDown={!pending && i !== categories.length - 1}
                      onUp={() => moveCategory(i, -1)}
                      onDown={() => moveCategory(i, 1)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="stk-pane stk-fill" aria-label="Seçili kategori">
          {selected ? (
            <>
              <CategorySettings
                key={`${selected.id}-${selected.name}-${selected.tracking}-${selected.is_active}`}
                category={selected}
                productCount={productCount}
                pending={pending}
                error={catError}
                onSave={(f) => saveCategory(f, setCatError)}
              />
              <div className="ay-fields-head">
                <h2 className="stk-pane-title">{selected.name} ek alanları</h2>
                <Button size="sm" variant="brand" onClick={() => openField(null)}>
                  Alan ekle
                </Button>
              </div>
              {catFields.length === 0 ? (
                <EmptyState title="Ek alan yok">Bu kategori yalnız marka ve model ile çalışıyor.</EmptyState>
              ) : (
                <div className="stk-scroll">
                  <table className="stk-table ay-fields" aria-label={`${selected.name} alanları`}>
                    <thead>
                      <tr>
                        <th>Ad</th>
                        <th>Tür</th>
                        <th>Seviye</th>
                        <th>Zorunlu</th>
                        <th>Durum</th>
                        <th>Sıra</th>
                      </tr>
                    </thead>
                    <tbody>
                      {catFields.map((f, i) => (
                        <tr key={f.id} className={f.is_active ? "" : "ay-off"} data-selected={fieldForm?.id === f.id}>
                          <td>
                            <button type="button" className="ay-link" aria-label={`${f.label} düzenle`} onClick={() => openField(f)}>
                              {f.label}
                            </button>
                            {f.type === "select" && f.options.length ? <small className="ay-opts">{f.options.join(", ")}</small> : null}
                          </td>
                          <td>{FIELD_TYPE_LABEL[f.type]}</td>
                          <td>{FIELD_LEVEL_LABEL[f.level]}</td>
                          <td>{f.required ? "Evet" : "Hayır"}</td>
                          <td>{f.is_active ? "Aktif" : "Pasif"}</td>
                          <td>
                            <span className="ay-move">
                              <button type="button" aria-label={`${f.label} yukarı taşı`} disabled={pending || i === 0} onClick={() => moveField(i, -1)}>
                                ↑
                              </button>
                              <button
                                type="button"
                                aria-label={`${f.label} aşağı taşı`}
                                disabled={pending || i === catFields.length - 1}
                                onClick={() => moveField(i, 1)}
                              >
                                ↓
                              </button>
                            </span>
                            <MoveMenu
                              name={f.label}
                              canUp={!pending && i !== 0}
                              canDown={!pending && i !== catFields.length - 1}
                              onUp={() => moveField(i, -1)}
                              onDown={() => moveField(i, 1)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="ay-note">
                Model kartındaki alan ürün için bir kez, cihazdaki alan her cihazda ayrı doldurulur. Alan silinmez, pasife alınır.
              </p>
            </>
          ) : (
            <EmptyState title="Kategori seçilmedi">Ek alan eklemek için önce bir kategori ekleyin.</EmptyState>
          )}
        </section>

        <aside ref={paneRef} className={`stk-pane stk-pane-sticky stk-fill ${catForm || fieldForm ? "" : "ay-aside-idle"}`} aria-label="Ayar formu">
          {catForm ? (
            <form
              className="ay-form"
              aria-label="Kategori ekle"
              onSubmit={(e) => {
                e.preventDefault();
                saveCategory(catForm, setFormError, () => setCatForm(null));
              }}
            >
              <h2 className="stk-pane-title" style={{ fontSize: 16 }}>
                Kategori ekle
              </h2>
              <Input label="Ad" value={catForm.name} maxLength={60} data-autofocus="" onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
              <Select
                label="Takip türü"
                hint={TRACKING_HINT[catForm.tracking]}
                value={catForm.tracking}
                onChange={(e) => setCatForm({ ...catForm, tracking: e.target.value as CategoryRow["tracking"] })}
              >
                <option value="imei">IMEI</option>
                <option value="serial">Seri no</option>
                <option value="qty">Adet</option>
              </Select>
              <Switch label="Aktif" checked={catForm.is_active} onChange={(e) => setCatForm({ ...catForm, is_active: e.target.checked })} />
              {formError ? (
                <div className="form-error" role="alert">
                  {formError}
                </div>
              ) : null}
              <div className="ay-form-foot">
                <Button variant="soft" onClick={() => setCatForm(null)} disabled={pending}>
                  Vazgeç
                </Button>
                <Button type="submit" variant="brand" disabled={pending}>
                  Kaydet
                </Button>
              </div>
            </form>
          ) : fieldForm && selected ? (
            <form
              className="ay-form"
              aria-label={fieldForm.id ? "Alanı düzenle" : "Alan ekle"}
              onSubmit={(e) => {
                e.preventDefault();
                saveField();
              }}
            >
              <h2 className="stk-pane-title" style={{ fontSize: 16 }}>
                {fieldForm.id ? "Alanı düzenle" : "Alan ekle"}
              </h2>
              <div className="stk-scroll ay-form-scroll">
                <Input label="Ad" value={fieldForm.label} maxLength={60} data-autofocus="" onChange={(e) => setFieldForm({ ...fieldForm, label: e.target.value })} />
                <Select
                  label="Tür"
                  hint={fieldForm.id ? "Tür oluşturulduktan sonra değişmez." : undefined}
                  value={fieldForm.type}
                  disabled={fieldForm.id !== null}
                  onChange={(e) => setFieldForm({ ...fieldForm, type: e.target.value as FieldRow["type"] })}
                >
                  <option value="text">Metin</option>
                  <option value="number">Sayı</option>
                  <option value="select">Seçim</option>
                  <option value="date">Tarih</option>
                </Select>
                <Select
                  label="Nerede doldurulur"
                  hint={fieldForm.id ? "Seviye oluşturulduktan sonra değişmez." : undefined}
                  value={fieldForm.level}
                  disabled={fieldForm.id !== null}
                  onChange={(e) => setFieldForm({ ...fieldForm, level: e.target.value as FieldRow["level"] })}
                >
                  <option value="product">Model kartında</option>
                  <option value="unit">Her cihazda</option>
                </Select>
                {fieldForm.type === "select" ? (
                  <Textarea
                    label="Seçenekler"
                    hint="Her satıra bir seçenek yazın."
                    rows={4}
                    value={fieldForm.optionsText}
                    onChange={(e) => setFieldForm({ ...fieldForm, optionsText: e.target.value })}
                  />
                ) : null}
                <Switch label="Zorunlu" checked={fieldForm.required} onChange={(e) => setFieldForm({ ...fieldForm, required: e.target.checked })} />
                <Switch label="Aktif" checked={fieldForm.is_active} onChange={(e) => setFieldForm({ ...fieldForm, is_active: e.target.checked })} />
              </div>
              {formError ? (
                <div className="form-error" role="alert">
                  {formError}
                </div>
              ) : null}
              <div className="ay-form-foot">
                <Button variant="soft" onClick={() => setFieldForm(null)} disabled={pending}>
                  Vazgeç
                </Button>
                <Button type="submit" variant="brand" disabled={pending}>
                  Kaydet
                </Button>
              </div>
            </form>
          ) : (
            <div className="ay-idle">
              <p className="stk-empty">Soldan bir kategori seçin, ortadaki listeden alan seçip düzenleyin ya da yeni kategori veya alan ekleyin.</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function CategorySettings({
  category,
  productCount,
  pending,
  error,
  onSave,
}: {
  category: CategoryRow;
  productCount: number;
  pending: boolean;
  error?: string;
  onSave: (f: CatForm) => void;
}) {
  const [f, setF] = useState<CatForm>({ id: category.id, name: category.name, tracking: category.tracking, is_active: category.is_active });
  const locked = productCount > 0;
  return (
    <form
      className="ay-cat-form"
      aria-label="Kategori ayarları"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(f);
      }}
    >
      <h2 className="stk-pane-title">Kategori ayarları</h2>
      <div className="ay-cat-grid">
        <Input label="Ad" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Select
          label="Takip türü"
          hint={locked ? `Bu kategoride ${productCount} model kartı var, takip türü değişmez.` : TRACKING_HINT[f.tracking]}
          value={f.tracking}
          disabled={locked}
          onChange={(e) => setF({ ...f, tracking: e.target.value as CategoryRow["tracking"] })}
        >
          <option value="imei">IMEI</option>
          <option value="serial">Seri no</option>
          <option value="qty">Adet</option>
        </Select>
        <div className="ay-cat-side">
          <Switch label="Aktif" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />
          <Button type="submit" size="sm" variant="brand" disabled={pending}>
            Kaydet
          </Button>
        </div>
      </div>
      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}
    </form>
  );
}
