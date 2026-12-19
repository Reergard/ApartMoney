import { useQuery } from '@tanstack/react-query';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

export function useAccounts() {
  const db = useDatabase();
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: () => db.accounts.list(),
  });
}
