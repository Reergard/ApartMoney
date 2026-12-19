import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Container } from '../shared/Container';
import { EmptyState } from '../shared/EmptyState';

/** Экран на всё окно: загрузка базы или ошибка, после которой работать нельзя. */
export function StatusScreen({ title, text }: { title: string; text?: string }) {
  return (
    <Container>
      <div style={{ paddingTop: 'calc(20dvh + var(--safe-top))' }}>
        <EmptyState title={title} text={text} />
      </div>
    </Container>
  );
}

export function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <StatusScreen title="Такой страницы нет" text="Вернись на главную через таб-бар." />;
  }
  const message = error instanceof Error ? error.message : String(error);
  return <StatusScreen title="Что-то сломалось" text={message} />;
}
