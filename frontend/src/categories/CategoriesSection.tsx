import { useState } from 'react';
import type { FormEvent } from 'react';
import { validateCategoryName } from '@apartmoney/core';
import type { Category, CategoryKind } from '@apartmoney/core';
import {
  CATEGORY_KIND_NAMES,
  useCategories,
  useCategoryUsage,
  useCreateCategory,
  useRemoveCategory,
  useRenameCategory,
} from '../services/categories.service';
import { pluralRu } from '../shared/plural';
import { BottomSheet } from '../shared/BottomSheet';
import { Button } from '../shared/Button';
import { Field } from '../shared/Field';
import { Icon } from '../shared/Icon';
import { Tabs } from '../shared/Tabs';
import styles from './Categories.module.css';

type Target = { mode: 'create'; kind: CategoryKind } | { mode: 'edit'; category: Category };

const KIND_TABS: readonly { id: CategoryKind; name: string }[] = [
  { id: 'expense', name: CATEGORY_KIND_NAMES.expense },
  { id: 'income', name: CATEGORY_KIND_NAMES.income },
];

/** Блок «Категории» во вкладке «Ещё»: базовые и свои, расходы и доходы отдельно. */
export function CategoriesSection() {
  const { data: categories = [] } = useCategories();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const list = categories.filter((c) => c.kind === kind);

  return (
    <section className={styles.section}>
      <div className={styles.headingRow}>
        <h2 className={styles.heading}>Категории</h2>
        <Button variant="ghost" onClick={() => setOpen((v) => !v)}>
          {open ? 'Свернуть' : `Показать · ${categories.length}`}
        </Button>
      </div>

      {open ? (
        <div className={styles.stack}>
          <Tabs
            label="Вид категорий"
            name="category-kind"
            options={KIND_TABS}
            value={kind}
            onChange={setKind}
          />
          <ul className={styles.list}>
            {list.map((category) => (
              <li key={category.id} className={styles.item}>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() => setTarget({ mode: 'edit', category })}
                >
                  <span>{category.name}</span>
                  {category.isSystem ? <span className={styles.muted}>базовая</span> : null}
                </button>
              </li>
            ))}
          </ul>
          <Button variant="secondary" block onClick={() => setTarget({ mode: 'create', kind })}>
            <Icon name="plus" size="1.25rem" /> Своя категория
          </Button>
        </div>
      ) : null}

      <BottomSheet
        open={target !== null}
        onClose={() => setTarget(null)}
        title={
          target === null
            ? ''
            : target.mode === 'create'
              ? `Новая категория: ${CATEGORY_KIND_NAMES[target.kind].toLowerCase()}`
              : target.category.name
        }
      >
        {target === null ? null : (
          <CategoryEditor
            key={target.mode === 'edit' ? target.category.id : `new-${target.kind}`}
            target={target}
            siblings={categories.filter(
              (c) => c.kind === (target.mode === 'edit' ? target.category.kind : target.kind),
            )}
            onDone={() => setTarget(null)}
          />
        )}
      </BottomSheet>
    </section>
  );
}

function CategoryEditor({
  target,
  siblings,
  onDone,
}: {
  target: Target;
  siblings: readonly Category[];
  onDone: () => void;
}) {
  const editing = target.mode === 'edit' ? target.category : null;
  const [name, setName] = useState(editing?.name ?? '');
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const create = useCreateCategory();
  const rename = useRenameCategory();
  const remove = useRemoveCategory();
  const usage = useCategoryUsage(editing?.id ?? null);
  const nameError = touched ? validateCategoryName(name, siblings, editing?.id) : null;
  const pending = create.isPending || rename.isPending;
  const error = (create.error ?? rename.error)?.message;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (validateCategoryName(name, siblings, editing?.id)) return;
    if (editing) rename.mutate({ category: editing, name }, { onSuccess: onDone });
    else if (target.mode === 'create')
      create.mutate({ kind: target.kind, name }, { onSuccess: onDone });
  };

  if (confirm && editing) {
    const count = usage.data ?? 0;
    return (
      <div className={styles.stack}>
        <p>
          Категория «{editing.name}» удалится.
          {count > 0
            ? ` ${count} ${pluralRu(count, 'операция останется', 'операции останутся', 'операций останутся')} без категории.`
            : ''}
        </p>
        {remove.error ? <p className={styles.error}>{remove.error.message}</p> : null}
        <div className={styles.actions}>
          <Button
            block
            disabled={remove.isPending}
            onClick={() => remove.mutate(editing.id, { onSuccess: onDone })}
          >
            Удалить
          </Button>
          <Button variant="ghost" block onClick={() => setConfirm(false)}>
            Отмена
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.stack} onSubmit={submit} noValidate>
      <Field
        label="Название"
        value={name}
        autoComplete="off"
        onChange={(e) => {
          setName(e.target.value);
          setTouched(true);
        }}
        onBlur={() => setTouched(true)}
        error={nameError ?? undefined}
      />
      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.actions}>
        <Button type="submit" block disabled={pending}>
          {editing ? 'Сохранить' : 'Добавить'}
        </Button>
        {editing ? (
          <Button variant="ghost" block className={styles.danger} onClick={() => setConfirm(true)}>
            Удалить категорию
          </Button>
        ) : null}
        <Button variant="ghost" block onClick={onDone}>
          Отмена
        </Button>
      </div>
    </form>
  );
}
