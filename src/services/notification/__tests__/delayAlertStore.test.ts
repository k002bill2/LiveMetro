/** delayAlertStore — 보낸 지연 알림 기록의 저장·복원과 깨진 값 처리. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ALERT_RECORD_TTL_MS,
  DELAY_ALERTS_SENT_KEY,
  loadSentAlerts,
  saveSentAlerts,
} from '../delayAlertStore';

const NOW = 1_800_000_000_000;
const put = (value: unknown): Promise<void> =>
  AsyncStorage.setItem(DELAY_ALERTS_SENT_KEY, JSON.stringify(value));

describe('delayAlertStore', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('저장한 기록을 그대로 읽고, 노선·상태·시각만 남긴다', async () => {
    const sent = new Map([['5', { status: 'suspended' as const, alertedAt: NOW - 1 }]]);
    expect(await saveSentAlerts(sent)).toBe(true);
    expect(JSON.parse((await AsyncStorage.getItem(DELAY_ALERTS_SENT_KEY)) ?? '')).toEqual({
      '5': { status: 'suspended', alertedAt: NOW - 1 },
    });
    expect(await loadSentAlerts(NOW)).toEqual(sent);
  });

  it('오래된 기록과 미래 시각 기록은 버린다', async () => {
    await put({
      '1': { status: 'delayed', alertedAt: NOW - ALERT_RECORD_TTL_MS },
      '2': { status: 'delayed', alertedAt: NOW - ALERT_RECORD_TTL_MS + 1 },
      '3': { status: 'delayed', alertedAt: NOW + 1 },
    });
    expect([...(await loadSentAlerts(NOW)).keys()]).toEqual(['2']);
  });

  it('모양이 틀린 항목만 버린다', async () => {
    await put({
      '1': { status: 'toString', alertedAt: NOW - 1 },
      '2': { status: 'delayed', alertedAt: '어제' },
      '3': null,
      '4': { status: 'delayed', alertedAt: NOW - 1 },
    });
    expect([...(await loadSentAlerts(NOW)).keys()]).toEqual(['4']);
  });

  it.each([null, [], 'x', 3])('객체가 아닌 값(%j)은 빈 기록이다', async (value) => {
    await put(value);
    expect(await loadSentAlerts(NOW)).toEqual(new Map());
  });

  it('읽기 실패는 빈 기록, 쓰기 실패는 false 다', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('io'));
    expect(await loadSentAlerts(NOW)).toEqual(new Map());
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('io'));
    expect(await saveSentAlerts(new Map())).toBe(false);
  });
});
