import styles from './Icon.module.css';

/** Имена символов из `public/sprite.svg`. Новая иконка — новый `<symbol>` там и имя здесь. */
export type IconName =
  | 'home'
  | 'payments'
  | 'transactions'
  | 'more'
  | 'back'
  | 'plus'
  | 'close'
  | 'check'
  | 'calm'
  | 'lock';

const SPRITE = `${import.meta.env.BASE_URL}sprite.svg`;

type Props = {
  name: IconName;
  /** Размер в CSS-единицах, по умолчанию 1.5rem. */
  size?: string;
  /** Подпись для экранного диктора. Без неё иконка декоративная. */
  label?: string;
};

export function Icon({ name, size, label }: Props) {
  return (
    <svg
      className={styles.icon}
      style={size ? { width: size, height: size } : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <use href={`${SPRITE}#${name}`} />
    </svg>
  );
}
