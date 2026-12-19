import styles from './Tabs.module.css';

type Props<T extends string> = {
  /** Подпись группы для экранного диктора. */
  label: string;
  /** Уникальное имя радиокнопок на странице. */
  name: string;
  options: readonly { id: T; name: string }[];
  value: T;
  onChange: (value: T) => void;
};

/** Вкладки-переключатель на всю ширину (2–4 варианта). На радиокнопках: стрелки и диктор работают сами. */
export function Tabs<T extends string>({ label, name, options, value, onChange }: Props<T>) {
  return (
    <div
      className={styles.tabs}
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => (
        <label
          key={option.id}
          className={value === option.id ? `${styles.tab} ${styles.active}` : styles.tab}
        >
          <input
            type="radio"
            className={styles.hidden}
            name={name}
            checked={value === option.id}
            onChange={() => onChange(option.id)}
          />
          {option.name}
        </label>
      ))}
    </div>
  );
}
