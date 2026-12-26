/**
 * delayAlertStore — 이미 보낸 노선 지연·중단 알림의 기록을 기기에 저장한다.
 *
 * 앱을 다시 켜도 같은 장애를 또 알리지 않기 위해서다. 노선, 상태, 발송 시각만 담는다.
 * 저장소를 읽거나 쓰지 못해도 throw 하지 않는다. 호출부는 메모리 기록으로 계속 동작한다.
 * 키는 `@livemetro` 접두라 계정을 삭제할 때 localDataPurge 가 함께 지운다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AlertedState } from './delayAlertDedup';

export const DELAY_ALERTS_SENT_KEY = '@livemetro/delayAlertsSent';
/** 이보다 오래된 기록은 읽을 때 버린다. 한 장애가 이어지는 시간보다 충분히 길다. */
export const ALERT_RECORD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 모양이 맞고 유효 기간 안인 기록만 돌려준다. 미래 시각은 기기 시계가 바뀐 흔적이라 버린다. */
function toAlertedState(value: unknown, now: number): AlertedState | null {
  if (!isRecord(value)) return null;
  const { status, alertedAt } = value;
  if (status !== 'delayed' && status !== 'suspended') return null;
  if (typeof alertedAt !== 'number' || alertedAt > now) return null;
  return now - alertedAt < ALERT_RECORD_TTL_MS ? { status, alertedAt } : null;
}

export async function loadSentAlerts(now: number): Promise<ReadonlyMap<string, AlertedState>> {
  try {
    const parsed: unknown = JSON.parse((await AsyncStorage.getItem(DELAY_ALERTS_SENT_KEY)) ?? '{}');
    if (!isRecord(parsed)) return new Map();
    return new Map(
      Object.entries(parsed).flatMap(([lineId, value]): [string, AlertedState][] => {
        const state = toAlertedState(value, now);
        return state ? [[lineId, state]] : [];
      })
    );
  } catch {
    return new Map();
  }
}

/** 저장에 성공하면 true. */
export async function saveSentAlerts(sent: ReadonlyMap<string, AlertedState>): Promise<boolean> {
  try {
    await AsyncStorage.setItem(DELAY_ALERTS_SENT_KEY, JSON.stringify(Object.fromEntries(sent)));
    return true;
  } catch {
    return false;
  }
}
