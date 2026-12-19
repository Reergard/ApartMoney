import { useEffect, useState } from 'react';
import { formatMoney, money } from '@finapp/core';

type Health = 'проверка' | 'ok' | 'не запущен';

export default function App() {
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

  return (
    <main className="shell">
      <p className="eyebrow">Личные финансы</p>
      <h1>FinApp</h1>
      <p>Каркас готов. Счета, платежи и лента до зарплаты собираются по дорожной карте.</p>
      <p className="sample">{formatMoney(money(1_000_000, 'CZK'))}</p>
      <p className="health">Бэкенд: {health}</p>
    </main>
  );
}
