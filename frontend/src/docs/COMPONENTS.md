# Компоненты

Перед новым компонентом проверь этот список. Мелкое — `shared/`, крупный блок экрана — `widgets/`. Новый компонент — строка здесь.

## shared/

| Компонент | Зачем | Главные свойства |
|---|---|---|
| `Container` | Колонка контента: боковые поля `--gutter`, ширина до `--content-max` | `className` |
| `ScreenHeader` | Заголовок вкладки с отступом под вырез | `title`, `action` |
| `Icon` | Иконка из `public/sprite.svg` | `name`, `size`, `label` (без него декоративная) |
| `MoneyText` | Сумма из `Money`. Формат из core, цифры моноширинные | `value`, `tone` (`default`, `muted`, `ok`, `warn`, `danger`), `size` (`sm`, `md`, `lg`) |
| `EmptyState` | Пустой экран или блок. Тихий интерфейс показывает его, когда всё в порядке | `title`, `text`, `icon`, `action` |
| `BottomSheet` | Панель снизу на нативном `<dialog>`. Esc, «Назад» и тап по затемнению закрывают | `open`, `onClose`, `title` |
| `Button` | Кнопка | `variant` (`primary`, `secondary`, `ghost`), `block` |
| `Field` | Поле ввода с подписью, подсказкой и ошибкой | `label`, `hint`, `error` и всё от `<input>` |

## widgets/

| Компонент | Зачем |
|---|---|
| `TabBar` | Нижняя навигация: Главная · Платежи · Операции · Ещё |

## Иконки

Символы в `public/sprite.svg`: `home`, `payments`, `transactions`, `more`, `back`, `plus`, `close`, `check`, `calm`. Новая иконка — `<symbol id="…">` в спрайте и имя в типе `IconName` в `shared/Icon.tsx`. Рисуются линией 24×24 в `currentColor`.

## Правила

- Компонент не считает деньги. `MoneyText` только форматирует, цвет суммы передаёт вызывающий.
- Цвета светофора: `--ok`, `--warn`, `--danger` и мягкие фоны `--ok-soft`, `--warn-soft`, `--danger-soft`.
- Минимальная высота нажимаемого элемента — `--tap` (44 px).
