import { useEffect, useState } from 'react';

type Health = 'проверка' | 'ok' | 'не запущен';

/** Отвечает ли Django. Нужен только для разработки, данные на сервер не уходят. */
export function useBackendHealth(): Health {
  const [health, setHealth] = useState<Health>('проверка');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health/', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('health');
        return response.json() as Promise<{ status?: string }>;
      })
      .then((body) => setHealth(body.status === 'ok' ? 'ok' : 'не запущен'))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setHealth('не запущен');
      });
    return () => controller.abort();
  }, []);

  return health;
}
