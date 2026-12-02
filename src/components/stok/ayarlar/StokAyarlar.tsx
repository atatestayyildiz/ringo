"use client";

import { useState, useTransition } from "react";
import {
  reorderCategoriesAction,
  reorderFieldsAction,
  saveCategoryAction,
  saveFieldAction,
} from "@/app/(app)/stok/ayarlar/actions";
import a from "@/components/ayarlar/ayarlar.module.css";
import s from "@/components/profil/profil.module.css";
import { Button, Card, Chip, EmptyState, Input, Modal, Select, Switch, Textarea, useToast } from "@/components/ui";
import {
  FIELD_LEVEL_LABEL,
  FIELD_TYPE_LABEL,
  parseOptions,
  TRACKING_HINT,
  TRACKING_LABEL,
  type CategoryRow,
  type FieldRow,
} from "./shared";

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

/** /stok/ayarlar: kategoriler ve seçili kategorinin ek alanları. Veri sunucudan gelir; her kayıt sayfayı tazeler. */
export function StokAyarlar({ categories, fields }: { categories: CategoryRow[]; fields: FieldRow[] }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [catForm, setCatForm] = useState<CatForm | null>(null);
  const [fieldForm, setFieldForm] = useState<FieldForm | null>(null);
  const [formError, setFormError] = useState<string | undefined>();

  const selected = categories.find((c) => c.id === pickedId) ?? categories[0] ?? null;
  const catFields = selected ? fields.filter((f) => f.category_id === selected.id) : [];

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

  const saveCategory = () => {
    if (!catForm) return;
    const f = catForm;
    if (!f.name.trim()) {
      setFormError("Kategori adı boş olamaz.");
      return;
    }
    start(async () => {
      const res = await safe(() =>
        saveCategoryAction({ id: f.id ?? undefined, name: f.name, tracking: f.tracking, is_active: f.is_active }),
      );
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      if (!f.id && res.id) setPickedId(res.id);
      toast(f.id ? "Kategori güncellendi." : "Kategori eklendi.");
      setCatForm(null);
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

  const openCategory = (c: CategoryRow | null) => {
    setFormError(undefined);
    setCatForm(
      c
        ? { id: c.id, name: c.name, tracking: c.tracking, is_active: c.is_active }
        : { id: null, name: "", tracking: "imei", is_active: true },
    );
  };

  const openField = (f: FieldRow | null) => {
    setFormError(undefined);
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

  return (
    <div className={a.cols}>
      <Card>
        <h2>Kategoriler</h2>
        <p className={s.sub}>Takip türü: IMEI, seri no ya da adet. Kategoride ürün varken takip türü değişmez.</p>

        {categories.length === 0 ? (
          <EmptyState
            title="Kategori yok"
            action={
              <Button variant="brand" onClick={() => openCategory(null)}>
                Kategori ekle
              </Button>
            }
          >
            Stoğa ürün girebilmek için önce bir kategori ekleyin.
          </EmptyState>
        ) : (
          <ul className={a.list} aria-label="Kategoriler">
            {categories.map((c, i) => (
              <li
                key={c.id}
                className={`${a.member} ${c.is_active ? "" : a.inactive}`}
                style={selected?.id === c.id ? { boxShadow: "inset 0 0 0 2px var(--brand), var(--shadow)" } : undefined}
              >
                <div className={a.memberTop}>
                  <div className={a.who}>
                    <b>
                      {c.name}
                      <Chip>{TRACKING_LABEL[c.tracking]}</Chip>
                      {!c.is_active ? <Chip className={a.off}>Pasif</Chip> : null}
                    </b>
                  </div>
                  <div className={a.controls}>
                    <Button
                      size="sm"
                      variant={selected?.id === c.id ? "ink" : "soft"}
                      aria-label={`${c.name} alanlarını göster`}
                      aria-pressed={selected?.id === c.id}
                      onClick={() => setPickedId(c.id)}
                    >
                      Alanlar
                    </Button>
                    <Button size="sm" variant="soft" aria-label={`${c.name} yukarı taşı`} disabled={pending || i === 0} onClick={() => moveCategory(i, -1)}>
                      Yukarı
                    </Button>
                    <Button
                      size="sm"
                      variant="soft"
                      aria-label={`${c.name} aşağı taşı`}
                      disabled={pending || i === categories.length - 1}
                      onClick={() => moveCategory(i, 1)}
                    >
                      Aşağı
                    </Button>
                    <Button size="sm" variant="soft" aria-label={`${c.name} düzenle`} onClick={() => openCategory(c)}>
                      Düzenle
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {categories.length > 0 ? (
          <div className={s.row}>
            <Button variant="brand" onClick={() => openCategory(null)}>
              Kategori ekle
            </Button>
          </div>
        ) : null}
      </Card>

      <Card>
        {selected ? (
          <>
            <h2>{selected.name} ek alanları</h2>
            <p className={s.sub}>
              Model kartındaki alan ürün için bir kez, cihazdaki alan her cihazda ayrı doldurulur. Alan silinmez, pasife alınır.
            </p>

            {catFields.length === 0 ? (
              <EmptyState title="Ek alan yok">Bu kategori yalnız marka ve model ile çalışıyor.</EmptyState>
            ) : (
              <ul className={a.list} aria-label={`${selected.name} alanları`}>
                {catFields.map((f, i) => (
                  <li key={f.id} className={`${a.member} ${f.is_active ? "" : a.inactive}`}>
                    <div className={a.memberTop}>
                      <div className={a.who}>
                        <b>
                          {f.label}
                          {f.required ? <Chip>Zorunlu</Chip> : null}
                          {!f.is_active ? <Chip className={a.off}>Pasif</Chip> : null}
                        </b>
                        <small>
                          {FIELD_TYPE_LABEL[f.type]}, {FIELD_LEVEL_LABEL[f.level]}
                          {f.type === "select" && f.options.length ? `: ${f.options.join(", ")}` : ""}
                        </small>
                      </div>
                      <div className={a.controls}>
                        <Button size="sm" variant="soft" aria-label={`${f.label} yukarı taşı`} disabled={pending || i === 0} onClick={() => moveField(i, -1)}>
                          Yukarı
                        </Button>
                        <Button
                          size="sm"
                          variant="soft"
                          aria-label={`${f.label} aşağı taşı`}
                          disabled={pending || i === catFields.length - 1}
                          onClick={() => moveField(i, 1)}
                        >
                          Aşağı
                        </Button>
                        <Button size="sm" variant="soft" aria-label={`${f.label} düzenle`} onClick={() => openField(f)}>
                          Düzenle
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className={s.row}>
              <Button variant="brand" onClick={() => openField(null)}>
                Alan ekle
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2>Ek alanlar</h2>
            <EmptyState title="Kategori seçilmedi">Ek alan eklemek için önce bir kategori ekleyin.</EmptyState>
          </>
        )}
      </Card>

      <Modal open={catForm !== null} onClose={() => (pending ? undefined : setCatForm(null))} title={catForm?.id ? "Kategoriyi düzenle" : "Kategori ekle"}>
        {catForm ? (
          <form
            className={a.formStack}
            onSubmit={(e) => {
              e.preventDefault();
              saveCategory();
            }}
          >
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
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setCatForm(null)} disabled={pending}>
                Vazgeç
              </Button>
              <Button type="submit" variant="brand" disabled={pending}>
                Kaydet
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={fieldForm !== null} onClose={() => (pending ? undefined : setFieldForm(null))} title={fieldForm?.id ? "Alanı düzenle" : "Alan ekle"}>
        {fieldForm ? (
          <form
            className={a.formStack}
            onSubmit={(e) => {
              e.preventDefault();
              saveField();
            }}
          >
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
            {formError ? (
              <div className="form-error" role="alert">
                {formError}
              </div>
            ) : null}
            <div className="modal-foot">
              <Button variant="soft" onClick={() => setFieldForm(null)} disabled={pending}>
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
