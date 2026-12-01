import { formatAppVersion } from '../appVersion';

describe('formatAppVersion', () => {
  it('네이티브 버전과 빌드가 있으면 v1.3.0 (12) 형식', () => {
    expect(
      formatAppVersion({ nativeVersion: '1.3.0', nativeBuild: '12', fallbackVersion: '9.9.9' }),
    ).toEqual({ value: 'v1.3.0 (12)', caption: 'LiveMetro 1.3.0 (12)' });
  });

  it('빌드가 null이면 빌드 생략', () => {
    expect(
      formatAppVersion({ nativeVersion: '1.3.0', nativeBuild: null, fallbackVersion: null }),
    ).toEqual({ value: 'v1.3.0', caption: 'LiveMetro 1.3.0' });
  });

  it('네이티브 버전이 null이면 Constants 폴백 사용', () => {
    expect(
      formatAppVersion({ nativeVersion: null, nativeBuild: null, fallbackVersion: '1.3.0' }),
    ).toEqual({ value: 'v1.3.0', caption: 'LiveMetro 1.3.0' });
  });

  it('버전이 전혀 없으면 대시', () => {
    expect(
      formatAppVersion({ nativeVersion: null, nativeBuild: '12', fallbackVersion: null }),
    ).toEqual({ value: '-', caption: 'LiveMetro -' });
  });
});
