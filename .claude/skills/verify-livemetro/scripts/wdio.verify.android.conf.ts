/**
 * verify-livemetro Android 실기기 WDIO 설정 — e2e/config/wdio.shared.conf.ts 를 재사용한다.
 * drive.sh(VERIFY_PLATFORM=android)가 --spec(절대경로)과 함께 호출한다.
 *
 * e2e/config/wdio.android.conf.ts 를 확장하지 않는 이유(실기기 데이터 보호):
 * - 'appium:noReset': false → 세션 시작 때 앱 데이터를 지운다(로그인 세션 소실).
 * - 'appium:app' → APK 를 설치한다. autoGrantPermissions → 권한 설정을 바꾼다.
 * 여기서는 설치된 앱에 붙기만 한다: app 없음, noReset·dontStopAppOnReset, autoLaunch:false(launch-android.sh 가 띄움).
 */
import type { Options } from '@wdio/types';
import { browser } from '@wdio/globals';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { config as sharedConfig } from '../../../../e2e/config/wdio.shared.conf';

const serial = process.env.VERIFY_ANDROID_SERIAL ?? 'R3CMC08YHMX';
const appiumPort = Number(process.env.VERIFY_APPIUM_PORT ?? '4723');
// uiautomator2 기본 systemPort 8200 은 이 호스트에서 docker 가 쓴다 — drive.sh 가 빈 포트를 넘긴다.
const systemPort = Number(process.env.VERIFY_UIA2_SYSTEM_PORT ?? '8201');
const outDir = process.env.VERIFY_OUT ?? join(process.cwd(), 'e2e/screenshots/verify');

const toFileSafe = (s: string): string => s.replace(/[/\\:*?"<>|\s]/g, '_');

export const config: Options.Testrunner = {
  ...sharedConfig,
  specs: [join(__dirname, 'specs/*.spec.ts')],
  specFileRetries: 0,
  // 세션 생성 실패를 되풀이하지 않는다 — 재시도마다 헬퍼 APK 설치를 다시 시도한다(2026-12-06 실측: 4회 반복).
  connectionRetryCount: 0,
  reporters: ['spec'],
  port: appiumPort,
  services: [
    [
      'appium',
      {
        args: { address: '127.0.0.1', port: appiumPort },
        logPath: join(outDir, 'appium-android'),
      },
    ],
  ],
  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:udid': serial,
      'appium:appPackage': 'com.livemetro.app',
      'appium:appActivity': '.MainActivity',
      'appium:autoLaunch': false,
      'appium:noReset': true,
      'appium:fullReset': false,
      'appium:dontStopAppOnReset': true,
      // 보안 잠금은 사람이 푼다 — Appium 의 잠금 해제 시도를 끈다(doctor 가 잠금 화면을 FAIL 로 막는다).
      'appium:skipUnlock': true,
      'appium:systemPort': systemPort,
      'appium:newCommandTimeout': 240,
      'appium:uiautomator2ServerLaunchTimeout': 120000,
      // 첫 세션은 기기에 UiA2 서버 APK 를 설치한다. 실기기(Play Protect 검사)에서 기본 20초를 넘겨 세션 생성이 실패했다.
      'appium:uiautomator2ServerInstallTimeout': 120000,
    },
  ],
  afterTest: async function (
    test: { parent?: string; title?: string },
    _context: unknown,
    { error }: { error?: Error }
  ): Promise<void> {
    if (!error) return;
    mkdirSync(outDir, { recursive: true });
    const name = toFileSafe(`FAIL-android-${test.parent ?? 'unknown'}-${test.title ?? 'unknown'}`);
    await browser.saveScreenshot(join(outDir, `${name}.png`));
  },
} as Options.Testrunner;
