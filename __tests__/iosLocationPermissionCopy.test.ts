/**
 * app.json 위치 권한 문구 — 앱의 실제 위치 사용 목적(주변 역 검색·자동 입력, 길안내 유지)과 일치해야 한다.
 */
import appJson from '../app.json';

const COPY = '주변 역을 찾고 가까운 역을 자동으로 입력하며, 길안내를 유지하는 데 위치를 사용합니다.';

describe('app.json location permission copy', () => {
  it('uses the approved sentence for both iOS Info.plist keys', () => {
    expect(appJson.expo.ios.infoPlist.NSLocationWhenInUseUsageDescription).toBe(COPY);
    expect(appJson.expo.ios.infoPlist.NSLocationAlwaysUsageDescription).toBe(COPY);
  });

  it('uses the approved sentence for the expo-location plugin', () => {
    const plugin = appJson.expo.plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === 'expo-location',
    );
    expect(plugin?.[1]).toMatchObject({ locationAlwaysAndWhenInUsePermission: COPY });
  });
});
