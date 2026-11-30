/**
 * Firebase App Check 브리지 — RNFB 네이티브 기기 증명 토큰을 Firebase JS SDK에 연결한다.
 *
 * - 앱은 Auth·Firestore·Functions를 JS SDK로 쓰고, 기기 증명(App Attest·Play Integrity)은
 *   네이티브에서만 가능하다. JS SDK `CustomProvider`가 RNFB 네이티브 토큰을 받아 오면
 *   JS Firestore·`httpsCallable`이 토큰을 자동 첨부한다.
 * - 모니터링 단계(집행 없음): 어떤 실패도 앱 기동을 막지 않는다(fail-open). getToken 실패는
 *   rejected Promise로 JS SDK에 넘기며, JS SDK는 이를 잡아 토큰 없이 요청을 진행한다.
 * - 토큰 값은 절대 로그·에러 메시지에 넣지 않는다. debug 토큰 값도 코드·env에 두지 않는다
 *   (기기가 생성해 네이티브 로그로 출력 → 소유자가 콘솔에 등록).
 * - 네이티브 모듈이 없는 환경(Jest, Expo Go, 웹, 구 바이너리)에서는 아무것도 등록하지 않는다.
 */
import { Platform } from 'react-native';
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
  getApp(): unknown;
}
interface RnfbAppCheckModule {
  initializeAppCheck(
    app: unknown,
    options: { provider: { providerOptions: NativeProviderOptions }; isTokenAutoRefreshEnabled: boolean },
  ): unknown;
  getToken(appCheck: unknown, forceRefresh?: boolean): Promise<{ token: string }>;
}

const APP_CHECK_ERROR = 'App Check native token unavailable';

/**
 * 빌드 시 env와 __DEV__로 네이티브 프로바이더를 고른다.
 * Android 기본값은 debug(preview: Play Console 미연결이라 Play Integrity 불가).
 * 허용 값 밖이면 debug. __DEV__면 양 플랫폼 모두 debug.
 */
export const resolveNativeProviderOptions = (
  androidEnv: string | undefined,
  isDev: boolean,
): NativeProviderOptions => ({
  android: { provider: !isDev && androidEnv === 'playIntegrity' ? 'playIntegrity' : 'debug' },
  apple: { provider: isDev ? 'debug' : 'appAttestWithDeviceCheckFallback' },
});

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
 * 모듈 부재·초기화 실패는 null (throw 없음). top-level import를 쓰지 않는 이유:
 * 네이티브 모듈이 없는 환경에서 import 시점 크래시를 막기 위해서다.
 */
const loadNativeTokenSource = (options: NativeProviderOptions): NativeTokenSource | null => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appModule = require('@react-native-firebase/app') as RnfbAppModule;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appCheckModule = require('@react-native-firebase/app-check') as RnfbAppCheckModule;
    const nativeAppCheck = appCheckModule.initializeAppCheck(appModule.getApp(), {
      provider: { providerOptions: options },
      isTokenAutoRefreshEnabled: true,
    });
    return {
      getToken: async (): Promise<string> =>
        (await appCheckModule.getToken(nativeAppCheck, false)).token,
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
  const options = resolveNativeProviderOptions(
    'androidProviderEnv' in deps
      ? deps.androidProviderEnv
      : process.env.EXPO_PUBLIC_APPCHECK_ANDROID_PROVIDER,
    deps.isDev ?? __DEV__,
  );
  const source = (deps.loadSource ?? loadNativeTokenSource)(options);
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
