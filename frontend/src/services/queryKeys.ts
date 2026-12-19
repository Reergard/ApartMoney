/** Ключи TanStack Query. После записи сбрасывай ключ той сущности, которую поменял. */
export const queryKeys = {
  settings: ['settings'] as const,
  /** Префикс всего, что касается счетов: списки и привязки. */
  accounts: ['accounts'] as const,
  accountList: (includeArchived: boolean) => ['accounts', 'list', { includeArchived }] as const,
  accountUsage: (id: string) => ['accounts', 'usage', id] as const,
  /** Операции и всё, что из них считается (переводы, предложения пар). */
  transactions: ['transactions'] as const,
  transactionList: ['transactions', 'list'] as const,
  transferDismissals: ['transactions', 'dismissed'] as const,
  categories: ['categories'] as const,
  categoryUsage: (id: string) => ['categories', 'usage', id] as const,
  rates: ['rates'] as const,
};
