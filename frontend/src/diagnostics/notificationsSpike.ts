import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

// Спайк 2. Временный код: ставит уведомления на 2, 12 и 60 минут вперёд,
// чтобы проверить доставку при закрытом приложении, после перезагрузки и в Doze.
// Интервалы больше 9 минут: Android пропускает allowWhileIdle не чаще раза в 9 минут.

const SPIKE_IDS = [9001, 9002, 9003];
const OFFSETS_MIN = [2, 12, 60];

export interface NotificationStatus {
  permission: string;
  exactAlarm: string;
  pending: string[];
}

export async function readNotificationStatus(): Promise<NotificationStatus> {
  if (!Capacitor.isNativePlatform()) {
    return { permission: 'только на телефоне', exactAlarm: '—', pending: [] };
  }
  const permission = (await LocalNotifications.checkPermissions()).display;
  const exactAlarm =
    Capacitor.getPlatform() === 'android'
      ? (await LocalNotifications.checkExactNotificationSetting()).exact_alarm
      : 'не нужно';
  const pending = (await LocalNotifications.getPending()).notifications
    .filter((n) => SPIKE_IDS.includes(n.id))
    .map((n) => `${n.id}: ${n.title ?? ''}`);
  return { permission, exactAlarm, pending };
}

export async function scheduleSpikeNotifications(): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Уведомления проверяются только на телефоне');
  }
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== 'granted') {
    throw new Error('Нет разрешения на уведомления');
  }
  await LocalNotifications.cancel({ notifications: SPIKE_IDS.map((id) => ({ id })) });

  const now = Date.now();
  const result = await LocalNotifications.schedule({
    notifications: SPIKE_IDS.map((id, i) => {
      const at = new Date(now + OFFSETS_MIN[i] * 60_000);
      const time = at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      return {
        id,
        title: `Тест ApartMoney: +${OFFSETS_MIN[i]} мин`,
        body: `Должно прийти в ${time}. Если пришло позже, запиши во сколько.`,
        schedule: { at, allowWhileIdle: true },
      };
    }),
  });
  return result.warning
    ? `Поставлено, но неточно: ${result.warning.message}`
    : 'Поставлено точно на 2, 12 и 60 минут';
}

export async function cancelSpikeNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await LocalNotifications.cancel({ notifications: SPIKE_IDS.map((id) => ({ id })) });
}

export async function openExactAlarmSettings(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  await LocalNotifications.changeExactNotificationSetting();
}
