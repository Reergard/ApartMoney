import { useEffect, useState } from 'react';
import { deleteSpikeDb, runDbSpike, type DbSpikeResult } from './dbSpike';
import { listenForSharedFiles, pickStatementFile, type FilePreview } from './fileSpike';
import {
  cancelSpikeNotifications,
  openExactAlarmSettings,
  readNotificationStatus,
  scheduleSpikeNotifications,
  type NotificationStatus,
} from './notificationsSpike';
import styles from './DiagnosticsScreen.module.css';

// Служебный экран спайков этапа 0. Попадает только в сборку `--mode spike`.
// Чек-лист проверки: docs/SPIKES.md.

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function DbBlock() {
  const [result, setResult] = useState<DbSpikeResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.block}>
      <h2>1. Зашифрованная база</h2>
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => run(async () => setResult(await runDbSpike()))}>
          Записать и прочитать
        </button>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              await deleteSpikeDb();
              setResult(null);
            })
          }
        >
          Удалить тестовую базу
        </button>
      </div>
      {result && (
        <dl className={styles.facts}>
          <dt>Зашифрована</dt>
          <dd className={result.encrypted ? styles.ok : styles.bad}>{result.encrypted ? 'да' : 'НЕТ'}</dd>
          <dt>Ключ уже был в хранилище</dt>
          <dd>{result.secretWasStored ? 'да' : 'нет, создан сейчас'}</dd>
          <dt>Записей в базе</dt>
          <dd>{result.rows}</dd>
          <dt>Последние</dt>
          <dd>
            {result.lastRuns.map((line) => (
              <div key={line} className={styles.mono}>
                {line}
              </div>
            ))}
          </dd>
        </dl>
      )}
      {error && <p className={styles.bad}>{error}</p>}
    </section>
  );
}

function NotificationsBlock() {
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  const [message, setMessage] = useState('');

  const refresh = () =>
    readNotificationStatus()
      .then(setStatus)
      .catch((e: unknown) => setMessage(errorText(e)));

  useEffect(() => {
    void refresh();
  }, []);

  const act = (action: () => Promise<string | void>) =>
    action()
      .then((text) => setMessage(text ?? ''))
      .catch((e: unknown) => setMessage(errorText(e)))
      .finally(() => void refresh());

  return (
    <section className={styles.block}>
      <h2>2. Уведомления при закрытом приложении</h2>
      <div className={styles.actions}>
        <button onClick={() => act(scheduleSpikeNotifications)}>Поставить на +2, +12, +60 мин</button>
        <button onClick={() => act(cancelSpikeNotifications)}>Отменить тестовые</button>
        <button onClick={() => act(openExactAlarmSettings)}>Точные будильники</button>
      </div>
      {status && (
        <dl className={styles.facts}>
          <dt>Разрешение</dt>
          <dd>{status.permission}</dd>
          <dt>Точные будильники</dt>
          <dd>{status.exactAlarm}</dd>
          <dt>Ожидают</dt>
          <dd>{status.pending.length ? status.pending.join(', ') : 'нет'}</dd>
        </dl>
      )}
      {message && <p>{message}</p>}
    </section>
  );
}

function FilesBlock() {
  const [files, setFiles] = useState<FilePreview[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const add = (file: FilePreview) => setFiles((prev) => [file, ...prev]);
    const handle = listenForSharedFiles(add, setError);
    return () => {
      void handle.then((h) => h?.remove());
    };
  }, []);

  const pick = () =>
    pickStatementFile()
      .then((file) => file && setFiles((prev) => [file, ...prev]))
      .catch((e: unknown) => setError(errorText(e)));

  return (
    <section className={styles.block}>
      <h2>3. Файл выписки (любой формат)</h2>
      <div className={styles.actions}>
        <button onClick={pick}>Выбрать файл выписки</button>
      </div>
      <p className={styles.hint}>Второй путь: в файловом менеджере или почте нажми «Поделиться» → ApartMoney.</p>
      {files.map((file, i) => (
        <dl key={`${file.name}-${i}`} className={styles.facts}>
          <dt>Откуда</dt>
          <dd>{file.source}</dd>
          <dt>Файл</dt>
          <dd>
            {file.name} · {file.mimeType} · {file.bytes} байт
          </dd>
          <dt>Формат</dt>
          <dd>
            {file.format} · {file.details}
          </dd>
          {file.firstLines.length > 0 && (
            <>
              <dt>Начало</dt>
              <dd>
                {file.firstLines.map((line, n) => (
                  <div key={n} className={styles.mono}>
                    {line}
                  </div>
                ))}
              </dd>
            </>
          )}
        </dl>
      ))}
      {error && <p className={styles.bad}>{error}</p>}
    </section>
  );
}

export default function DiagnosticsScreen() {
  return (
    <main className={styles.screen}>
      <p className={styles.hint}>Тестовая сборка</p>
      <h1>Диагностика</h1>
      <DbBlock />
      <NotificationsBlock />
      <FilesBlock />
    </main>
  );
}
