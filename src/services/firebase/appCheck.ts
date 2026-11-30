/**
 * Firebase App Check 브리지 — RNFB 네이티브 기기 증명 토큰을 Firebase JS SDK에 연결한다.
 *
 * - 앱은 Auth·Firestore·Functions를 JS SDK로 쓰고, 기기 증명(App Attest·Play Integrity)은
 *   네이티브에서만 가능하다. JS SDK `CustomProvider`가 RNFB 네이티브 토큰을 받아 오면
 *   JS Firestore·`httpsCallable`이 토큰을 자동 첨부한다.
 * - 모니터링 단계(집행 없음): 어떤 실패도 앱 기동을 막지 않는다(fail-open). getToken 실패는
 *   rejected Promise로 JS SDK에 넘기며, JS SDK는 이를 잡아 토큰 없이 요청을 진행한다.
 * - JS 브리지는 토큰·원본 오류를 전달/출력하지 않는다(네이티브 SDK 로그와 debug secret
 *   안내 로그는 별개). debug secret 값은 코드·env에 두지 않는다.
 * - 네이티브 모듈이 없는 환경(Jest, Expo Go, 웹, 구 바이너리)에서는 아무것도 등록하지 않는다.
 */
import { Platform, TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';
import type { FirebaseApp } from 'firebase/app';
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';
import type { AppCheck, AppCheckToken } from 'firebase/app-check';

export type AndroidAppCheckProvider = 'debug' | 'playIntegrity';
export type AppleAppCheckProvider = 'debug' | 'appAttestWithDeviceCheckFallback';

export interface NativeProviderOptions {
  readonly android: { readonly provider: AndroidAppCheckProvider };
  readonly apple: { readonly provider: AppleAppCheckProvider };
}

/** 네이티브 App Check에서 토큰 문자열을 꺼내는 최소 인터페이스 (테스트 주입 지점). */
export interface NativeTokenSource {
  getToken(): Promise<string>;
}

/** RNFB 모듈 중 이 브리지가 쓰는 부분만 (lazy require 결과의 형태). */
interface RnfbAppModule {
  getApp(): { readonly name: string };
}

/** RNFB 26.4.2 specs/NativeRNFBTurboAppCheck.ts의 원시 네이티브 계약. */
interface RnfbNativeAppCheck extends TurboModule {
  configureProvider(appName: string, provider: AndroidAppCheckProvider | AppleAppCheckProvider, debugToken: null): Promise<void>;
  setTokenAutoRefreshEnabled(appName: string, enabled: boolean): void;
  getToken(appName: string, forceRefresh: boolean): Promise<{ token: string }>;
}

const APP_CHECK_ERROR = 'App Check native token unavailable';

/** release는 명시적 Android 값만 허용한다. __DEV__는 양 플랫폼 모두 debug. */
export const resolveNativeProviderOptions = (
  androidEnv: string | undefined,
  isDev: boolean,
): NativeProviderOptions | null => {
  if (!isDev && androidEnv !== 'debug' && androidEnv !== 'playIntegrity') {
    return null;
  }
  return {
    android: { provider: !isDev && androidEnv === 'playIntegrity' ? 'playIntegrity' : 'debug' },
    apple: { provider: isDev ? 'debug' : 'appAttestWithDeviceCheckFallback' },
  };
};

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** base64url → 문자열(ASCII). 잘못된 문자가 있으면 null. 전역 atob 의존을 피한다. */
const decodeBase64Url = (input: string): string | null => {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  let bits = 0;
  let buffer = 0;
  let out = '';
  for (const ch of normalized) {
    const value = BASE64_CHARS.indexOf(ch);
    if (value < 0) {
      return null;
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
};

/**
 * App Check JWT의 `exp`(초)를 밀리초로 변환한다.
 * 형식 오류·exp 누락·비정상 값·이미 만료(nowMs 이하)면 null.
 */
export const decodeJwtExpMillis = (token: string, nowMs: number): number | null => {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }
  const json = decodeBase64Url(parts[1]);
  if (json === null) {
    return null;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof payload !== 'object' || payload === null) {
    return null;
  }
  const exp = (payload as { exp?: unknown }).exp;
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= 0) {
    return null;
  }
  const expMillis = exp * 1000;
  return expMillis > nowMs ? expMillis : null;
};

/** 네이티브 토큰 → JS SDK AppCheckToken. 실패는 토큰 값을 담지 않은 Error로 reject. */
export const createTokenGetter =
  (sourcePromise: Promise<NativeTokenSource | null>, now: () => number = Date.now) =>
  async (): Promise<AppCheckToken> => {
    const source = await sourcePromise;
    if (!source) {
      throw new Error(APP_CHECK_ERROR);
    }
    let token: string;
    try {
      token = await source.getToken();
    } catch {
      // 네이티브 에러 메시지에 토큰·기기 정보가 섞일 수 있으므로 원문을 전달하지 않는다.
      throw new Error(APP_CHECK_ERROR);
    }
    const expireTimeMillis = typeof token === 'string' ? decodeJwtExpMillis(token, now()) : null;
    if (expireTimeMillis === null) {
      throw new Error('App Check token has invalid expiry');
    }
    return { token, expireTimeMillis };
  };

/**
 * RNFB 네이티브 App Check를 한 번만 초기화하고 토큰 소스를 돌려준다.
 * 모듈 부재·동기 실패는 null, 비동기 실패는 토큰 요청 시 고정 오류로 처리한다.
 * RNFB top-level import를 쓰지 않는 이유:
 * 네이티브 모듈이 없는 환경에서 import 시점 크래시를 막기 위해서다.
 */
const loadNativeTokenSource = (
  options: NativeProviderOptions,
  platform: 'ios' | 'android',
): NativeTokenSource | null => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appModule = require('@react-native-firebase/app') as RnfbAppModule;
    const native = TurboModuleRegistry.get<RnfbNativeAppCheck>('NativeRNFBTurboAppCheck');
    if (!native) {
      return null;
    }
    const appName = appModule.getApp().name;
    const provider = platform === 'ios' ? options.apple.provider : options.android.provider;
    // modular initializeAppCheck는 동기 반환하며 완료 Promise를 공개하지 않는다.
    // 같은 SDK의 네이티브 설정 API를 한 번 호출하고 모든 getToken이 준비 Promise를 공유한다.
    const ready = native.configureProvider(appName, provider, null)
      .then(() => {
        native.setTokenAutoRefreshEnabled(appName, true);
        return true;
      })
      // 등록 직후 실패해도 unhandled rejection·원문 로그를 남기지 않는다.
      .catch(() => false);
    return {
      getToken: async (): Promise<string> => {
        if (!await ready) {
          throw new Error(APP_CHECK_ERROR);
        }
        return (await native.getToken(appName, false)).token;
      },
    };
  } catch {
    return null;
  }
};

export interface RegisterAppCheckDeps {
  readonly platform?: string;
  readonly loadSource?: (options: NativeProviderOptions) => NativeTokenSource | null;
  readonly androidProviderEnv?: string;
  readonly isDev?: boolean;
}

/**
 * JS 앱에 App Check를 동기 등록한다. Firestore·Functions·Auth를 처음 쓰기 전에 호출해야 한다.
 * 등록하지 못하면 null (앱은 App Check 없이 기존과 동일하게 동작).
 */
export const registerAppCheck = (
  app: FirebaseApp,
  deps: RegisterAppCheckDeps = {},
): AppCheck | null => {
  const platform = deps.platform ?? Platform.OS;
  if (platform !== 'ios' && platform !== 'android') {
    return null;
  }
  // iOS는 Android env와 독립적이다. 미사용 Android 필드만 명시적 값으로 채운다.
  const options = resolveNativeProviderOptions(
    platform === 'ios' ? 'debug' : ('androidProviderEnv' in deps
      ? deps.androidProviderEnv
      : process.env.EXPO_PUBLIC_APPCHECK_ANDROID_PROVIDER),
    deps.isDev ?? __DEV__,
  );
  if (!options) {
    if (__DEV__) {
      console.warn('[firebase] App Check registration skipped: invalid Android provider');
    }
    return null;
  }
  const source = deps.loadSource
    ? deps.loadSource(options)
    : loadNativeTokenSource(options, platform);
  if (!source) {
    return null;
  }
  try {
    return initializeAppCheck(app, {
      provider: new CustomProvider({ getToken: createTokenGetter(Promise.resolve(source)) }),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    if (__DEV__) {
      console.warn('[firebase] App Check registration skipped');
    }
    return null;
  }
};
