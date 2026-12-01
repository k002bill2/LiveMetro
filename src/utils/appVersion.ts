/**
 * 앱 버전 표시 (#469)
 * 설정 > 앱 정보 행(v1.3.0 (12))과 하단 캡션(LiveMetro 1.3.0 (12))이 같은 값을 쓴다.
 * 네이티브 값 우선 → 없으면(웹·Jest) expo-constants의 expoConfig.version 폴백.
 */
import * as Application from 'expo-application';
import Constants from 'expo-constants';

export interface AppVersionSource {
  readonly nativeVersion: string | null;
  readonly nativeBuild: string | null;
  readonly fallbackVersion: string | null;
}

export interface AppVersionInfo {
  /** 행 값: 'v1.3.0 (12)' / 'v1.3.0' / '-' */
  readonly value: string;
  /** 하단 캡션: 'LiveMetro 1.3.0 (12)' */
  readonly caption: string;
}

export const formatAppVersion = (source: AppVersionSource): AppVersionInfo => {
  const version = source.nativeVersion || source.fallbackVersion || null;
  if (!version) return { value: '-', caption: 'LiveMetro -' };
  const label = source.nativeBuild ? `${version} (${source.nativeBuild})` : version;
  return { value: `v${label}`, caption: `LiveMetro ${label}` };
};

export const getAppVersion = (): AppVersionInfo => {
  try {
    return formatAppVersion({
      nativeVersion: Application.nativeApplicationVersion ?? null,
      nativeBuild: Application.nativeBuildVersion ?? null,
      fallbackVersion: Constants.expoConfig?.version ?? null,
    });
  } catch {
    return formatAppVersion({ nativeVersion: null, nativeBuild: null, fallbackVersion: null });
  }
};
