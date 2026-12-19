import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { openDatabase } from '../db';
import type { Database, OpenedDatabase } from '../db';
import { DatabaseContext } from './databaseContext';

/*
 * База открывается один раз на всё приложение. Обещание хранится на уровне модуля:
 * StrictMode вызывает эффекты дважды, а два экземпляра sql.js перезаписывали бы
 * один и тот же файл в IndexedDB.
 */
let opening: Promise<OpenedDatabase> | null = null;

function openOnce(): Promise<OpenedDatabase> {
  opening ??= openDatabase();
  return opening;
}

type State =
  | { status: 'opening' }
  | { status: 'ready'; db: Database }
  | { status: 'failed'; message: string };

type Props = {
  children: ReactNode;
  /** Что показать, пока база открывается или если открыть не удалось. */
  fallback: (state: { status: 'opening' } | { status: 'failed'; message: string }) => ReactNode;
};

export function DatabaseProvider({ children, fallback }: Props) {
  const [state, setState] = useState<State>({ status: 'opening' });

  useEffect(() => {
    let active = true;
    openOnce().then(
      (opened) => active && setState({ status: 'ready', db: opened.db }),
      (error: unknown) =>
        active &&
        setState({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
        }),
    );
    return () => {
      active = false;
    };
  }, []);

  if (state.status !== 'ready') return fallback(state);
  return <DatabaseContext value={state.db}>{children}</DatabaseContext>;
}
