import type { Id } from './account';

export type CategoryKind = 'expense' | 'income';

export type Category = {
  id: Id;
  name: string;
  kind: CategoryKind;
  parentId: Id | null;
  isSystem: boolean;
};
