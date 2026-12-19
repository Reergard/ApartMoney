import type { CurrencyCode } from '../money/money';
import type { Id } from './account';

/** Крупная цель (ремонт, переезд, отпуск). Её траты не смешиваются с бытом в общих графиках. */
export type Project = {
  id: Id;
  name: string;
  note: string;
  targetMinor: number | null;
  currency: CurrencyCode;
  archived: boolean;
};
