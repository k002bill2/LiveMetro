import {
  createTokenGetter,
  decodeJwtExpMillis,
  registerAppCheck,
  resolveNativeProviderOptions,
} from '@/services/firebase/appCheck';
import type { NativeTokenSource } from '@/services/firebase/appCheck';
import type { FirebaseApp } from 'firebase/app';
import { TurboModuleRegistry } from 'react-native';

jest.mock('@react-native-firebase/app', () => ({
  getApp: (): { name: string } => ({ name: '[DEFAULT]' }),
}));

const mockInitializeAppCheck = jest.fn();
const mockCustomProvider = jest.fn();
jest.mock('firebase/app-check', () => ({
  initializeAppCheck: (...args: unknown[]) => mockInitializeAppCheck(...args),
  CustomProvider: function CustomProvider(this: unknown, opts: unknown) {
    mockCustomProvider(opts);
    return { opts };
  },
}));

const b64url = (s: string): string =>
  Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload: object): string => `${b64url('{"alg":"RS256"}')}.${b64url(JSON.stringify(payload))}.sig`;

const NOW = 1_800_000_000_000;
const fakeApp = { name: '[DEFAULT]' } as FirebaseApp;

describe('decodeJwtExpMillis', () => {
  it('정상 exp(초)를 밀리초로 변환한다', () => {
    expect(decodeJwtExpMillis(jwt({ exp: NOW / 1000 + 3600 }), NOW)).toBe(NOW + 3_600_000);
  });
  it('exp 누락이면 null', () => {
    expect(decodeJwtExpMillis(jwt({ iat: 1 }), NOW)).toBeNull();
  });
  it.each([
    ['문자열 exp', jwt({ exp: '123' })],
    ['음수 exp', jwt({ exp: -5 })],
    ['세그먼트 수 오류', 'a.b'],
    ['base64 아님', 'a.!!!.c'],
    ['JSON 아님', `x.${b64url('not json')}.y`],
  ])('비정상(%s)이면 null', (_label, token) => {
    expect(decodeJwtExpMillis(token, NOW)).toBeNull();
  });
  it('이미 만료(과거·현재)면 null', () => {
    expect(decodeJwtExpMillis(jwt({ exp: NOW / 1000 - 1 }), NOW)).toBeNull();
    expect(decodeJwtExpMillis(jwt({ exp: NOW / 1000 }), NOW)).toBeNull();
  });
});

describe('resolveNativeProviderOptions', () => {
  it.each([undefined, '', 'safetyNet', 'playintegrity', ' debug '])(
    'release: 미설정·오타 %s 는 등록 후보 없음', (value) => {
      expect(resolveNativeProviderOptions(value, false)).toBeNull();
    },
  );
  it.each(['debug', 'playIntegrity'])('release: 명시값 %s 사용', (value) => {
    expect(resolveNativeProviderOptions(value, false)).toEqual({
      android: { provider: value },
      apple: { provider: 'appAttestWithDeviceCheckFallback' },
    });
  });
  it.each([undefined, 'typo', 'debug', 'playIntegrity'])('__DEV__면 env %s와 무관하게 양 플랫폼 debug', (value) => {
    expect(resolveNativeProviderOptions(value, true)).toEqual({
      android: { provider: 'debug' },
      apple: { provider: 'debug' },
    });
  });
});

describe('createTokenGetter', () => {
  const source = (impl: () => Promise<string>): Promise<NativeTokenSource> =>
    Promise.resolve({ getToken: impl });

  it('네이티브 토큰과 exp 기반 expireTimeMillis를 반환한다', async () => {
    const token = jwt({ exp: NOW / 1000 + 600 });
    const get = createTokenGetter(source(async () => token), () => NOW);
    await expect(get()).resolves.toEqual({ token, expireTimeMillis: NOW + 600_000 });
  });

  it('네이티브 실패는 토큰·원문 없는 Error로 reject한다', async () => {
    const secret = jwt({ exp: NOW / 1000 + 600 });
    const get = createTokenGetter(
      source(async () => {
        throw new Error(`native failure ${secret}`);
      }),
      () => NOW,
    );
    const err = await get().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(secret);
    expect((err as Error).message).not.toContain('native failure');
  });

  it('만료된 토큰은 reject하고 메시지에 토큰을 넣지 않는다', async () => {
    const expired = jwt({ exp: NOW / 1000 - 10 });
    const get = createTokenGetter(source(async () => expired), () => NOW);
    const err = await get().catch((e: unknown) => e);
    expect((err as Error).message).not.toContain(expired);
  });

  it('소스가 없으면 reject한다(throw 동기 아님)', async () => {
    const get = createTokenGetter(Promise.resolve(null), () => NOW);
    const result = get();
    expect(result).toBeInstanceOf(Promise);
    await expect(result).rejects.toThrow('App Check native token unavailable');
  });

  it('JS 브리지는 토큰 값을 console에 남기지 않는다', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
    const token = jwt({ exp: NOW / 1000 + 600 });
    await createTokenGetter(source(async () => token), () => NOW)();
    await createTokenGetter(source(async () => jwt({})), () => NOW)().catch(() => undefined);
    for (const spy of spies) {
      const logged = JSON.stringify(spy.mock.calls);
      expect(logged).not.toContain(token);
      spy.mockRestore();
    }
  });
});

describe('registerAppCheck', () => {
  beforeEach(() => {
    mockInitializeAppCheck.mockReset().mockReturnValue({ app: fakeApp });
    mockCustomProvider.mockReset();
  });

  afterEach(() => { jest.restoreAllMocks(); });

  it('네이티브 모듈이 없으면 아무것도 등록하지 않는다(no-op)', () => {
    expect(registerAppCheck(fakeApp, { platform: 'ios', loadSource: () => null })).toBeNull();
    expect(mockInitializeAppCheck).not.toHaveBeenCalled();
  });

  it('기본 로더: Jest처럼 RNFB 네이티브가 없으면 throw 없이 null', () => {
    expect(() => registerAppCheck(fakeApp, { platform: 'android' })).not.toThrow();
    expect(mockInitializeAppCheck).not.toHaveBeenCalled();
  });

  it('웹은 no-op', () => {
    const loadSource = jest.fn();
    expect(registerAppCheck(fakeApp, { platform: 'web', loadSource })).toBeNull();
    expect(loadSource).not.toHaveBeenCalled();
  });

  it('네이티브가 있으면 CustomProvider로 자동 갱신 등록한다', () => {
    const loadSource = jest.fn(() => ({ getToken: async (): Promise<string> => 'x' }));
    const result = registerAppCheck(fakeApp, {
      platform: 'android',
      loadSource,
      androidProviderEnv: 'playIntegrity',
      isDev: false,
    });
    expect(result).toEqual({ app: fakeApp });
    expect(loadSource).toHaveBeenCalledWith({
      android: { provider: 'playIntegrity' },
      apple: { provider: 'appAttestWithDeviceCheckFallback' },
    });
    expect(mockInitializeAppCheck).toHaveBeenCalledWith(
      fakeApp,
      expect.objectContaining({ isTokenAutoRefreshEnabled: true }),
    );
    expect(mockCustomProvider).toHaveBeenCalledWith({ getToken: expect.any(Function) });
  });

  it.each([undefined, '', 'typo'])('release Android %s이면 네이티브·JS 등록 생략', (value) => {
    const loadSource = jest.fn();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(registerAppCheck(fakeApp, {
      platform: 'android', isDev: false, androidProviderEnv: value, loadSource,
    })).toBeNull();
    expect(loadSource).not.toHaveBeenCalled();
    expect(mockInitializeAppCheck).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[firebase] App Check registration skipped: invalid Android provider');
    warn.mockRestore();
  });

  it('release iOS는 Android env가 없어도 등록한다', () => {
    const loadSource = jest.fn(() => ({ getToken: async (): Promise<string> => 'x' }));
    expect(registerAppCheck(fakeApp, {
      platform: 'ios', isDev: false, androidProviderEnv: undefined, loadSource,
    })).toEqual({ app: fakeApp });
    expect(loadSource).toHaveBeenCalledWith(expect.objectContaining({
      apple: { provider: 'appAttestWithDeviceCheckFallback' },
    }));
  });

  it.each(['ios', 'android'])('%s: 첫·동시 토큰은 한 번의 네이티브 설정 완료를 기다린다', async (platform) => {
    let finish: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => { finish = resolve; });
    const token = jwt({ exp: Date.now() / 1000 + 600 });
    const native = {
      getConstants: (): Record<string, never> => ({}),
      configureProvider: jest.fn(() => ready),
      setTokenAutoRefreshEnabled: jest.fn(),
      getToken: jest.fn(async (): Promise<{ token: string }> => ({ token })),
    };
    const registry = jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue(native);
    registerAppCheck(fakeApp, { platform, isDev: false, androidProviderEnv: 'playIntegrity' });
    const getter = mockCustomProvider.mock.calls[0][0].getToken as () => Promise<unknown>;
    const first = getter();
    const second = getter();
    await Promise.resolve();
    expect(native.getToken).not.toHaveBeenCalled();
    expect(native.setTokenAutoRefreshEnabled).not.toHaveBeenCalled();
    finish();
    await Promise.all([first, second]);
    await getter();
    expect(native.configureProvider).toHaveBeenCalledTimes(1);
    expect(native.configureProvider).toHaveBeenCalledWith('[DEFAULT]',
      platform === 'ios' ? 'appAttestWithDeviceCheckFallback' : 'playIntegrity', null);
    expect(native.getToken).toHaveBeenCalledWith('[DEFAULT]', false);
    expect(native.setTokenAutoRefreshEnabled).toHaveBeenCalledTimes(1);
    registry.mockRestore();
  });

  it('네이티브 설정 비동기 실패는 fail-open이며 JS 오류 원문을 버린다', async () => {
    const native = {
      getConstants: (): Record<string, never> => ({}),
      configureProvider: jest.fn(async (): Promise<void> => { throw new Error('native secret'); }),
      setTokenAutoRefreshEnabled: jest.fn(),
      getToken: jest.fn(),
    };
    const registry = jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue(native);
    expect(registerAppCheck(fakeApp, { platform: 'ios', isDev: false })).toEqual({ app: fakeApp });
    // JS SDK가 토큰을 즉시 요청하지 않아도 rejected Promise가 유출되지 않는다.
    await Promise.resolve();
    await Promise.resolve();
    const getter = mockCustomProvider.mock.calls[0][0].getToken as () => Promise<unknown>;
    await expect(getter()).rejects.toThrow('App Check native token unavailable');
    expect(native.getToken).not.toHaveBeenCalled();
    registry.mockRestore();
  });

  it('네이티브 설정 동기 실패도 기동을 막지 않는다', () => {
    const native = {
      getConstants: (): Record<string, never> => ({}),
      configureProvider: jest.fn((): never => { throw new Error('native secret'); }),
      setTokenAutoRefreshEnabled: jest.fn(),
      getToken: jest.fn(),
    };
    jest.spyOn(TurboModuleRegistry, 'get').mockReturnValue(native);
    expect(registerAppCheck(fakeApp, { platform: 'ios', isDev: false })).toBeNull();
    expect(mockInitializeAppCheck).not.toHaveBeenCalled();
  });

  it('JS 등록이 throw해도 기동을 막지 않고 null', () => {
    mockInitializeAppCheck.mockImplementation(() => {
      throw new Error('already initialized');
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(
      registerAppCheck(fakeApp, { platform: 'ios', loadSource: () => ({ getToken: async (): Promise<string> => 'x' }) }),
    ).toBeNull();
    warn.mockRestore();
  });
});
