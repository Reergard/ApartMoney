import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { DatabaseProvider } from '../services/database';
import { StatusScreen } from './StatusScreen';

/*
 * Данные локальные, поэтому запросы не устаревают сами и не перезапрашиваются
 * при фокусе окна. После записи сервис сбрасывает нужный ключ.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      retry: false,
    },
  },
});

export function Providers({ children }: { children: ReactNode }) {
  return (
    <DatabaseProvider
      fallback={(state) =>
        state.status === 'opening' ? null : (
          <StatusScreen title="Не удалось открыть базу" text={state.message} />
        )
      }
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </DatabaseProvider>
  );
}
