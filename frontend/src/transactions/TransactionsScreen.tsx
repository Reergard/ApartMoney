import { Container } from '../shared/Container';
import { EmptyState } from '../shared/EmptyState';
import { ScreenHeader } from '../shared/ScreenHeader';

/** Список операций. Каркас: ручной ввод — этап 5, импорт выписок — этап 6. */
export function TransactionsScreen() {
  return (
    <Container>
      <ScreenHeader title="Операции" />
      <EmptyState
        icon="transactions"
        title="Операций пока нет"
        text="Их можно будет внести вручную или загрузить выписку из банка."
      />
    </Container>
  );
}
