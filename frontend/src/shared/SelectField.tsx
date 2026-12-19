import { useId } from 'react';
import type { SelectHTMLAttributes } from 'react';
import styles from './Field.module.css';

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  error?: string;
  options: readonly { value: string; label: string; group?: string }[];
  /** Пустой первый пункт («Выбери…»), пока ничего не выбрано. */
  placeholder?: string;
};

/** Выпадающий список с подписью, подсказкой и ошибкой — пара к `Field`. */
export function SelectField({
  label,
  hint,
  error,
  options,
  placeholder,
  className,
  ...select
}: Props) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  const groups = [...new Set(options.map((o) => o.group ?? ''))];
  const render = (list: typeof options) =>
    list.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ));
  return (
    <div className={className ? `${styles.field} ${className}` : styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <select
        id={id}
        className={styles.input}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        {...select}
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {groups.length > 1
          ? groups.map((group) => (
              <optgroup key={group} label={group}>
                {render(options.filter((o) => (o.group ?? '') === group))}
              </optgroup>
            ))
          : render(options)}
      </select>
      {note ? (
        <p id={noteId} className={error ? styles.error : styles.hint}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
