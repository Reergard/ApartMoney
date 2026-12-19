import { Container } from '../shared/Container';
import { EmptyState } from '../shared/EmptyState';
import { ScreenHeader } from '../shared/ScreenHeader';

/** Регулярные платежи по счетам. Каркас: список и статусы появятся на этапе 7. */
export function PaymentsScreen() {
  return (
    <Container>
      <ScreenHeader title="Платежи" />
      <EmptyState
        icon="payments"
        title="Регулярных платежей пока нет"
        text="Аренда, подписки, страховки. У каждого будет свой счёт и статус оплаты."
      />
    </Container>
  );
}
