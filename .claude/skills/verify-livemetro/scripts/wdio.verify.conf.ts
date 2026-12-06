/**
 * verify-livemetro 전용 WDIO 설정 — e2e/config/wdio.shared.conf.ts 를 재사용하고
 * iOS 캡에서 기기·포트·증거 경로만 바꾼다. drive.sh 가 --spec(절대경로)과 함께 호출한다.
 *
 * e2e/config/wdio.ios.conf.ts 와 다른 점:
 * - 'appium:autoLaunch': false — dev client 는 launch-ios.sh 가 Metro URL 딥링크로 띄운다.
 *   Appium 이 bundleId 로 새로 띄우면 Metro 에 연결되지 않은 dev launcher 화면이 뜬다.
 * - 'appium:noReset': true — 설치·데이터 초기화는 launch-ios.sh 몫.
 * - specFileRetries 0 — 실패 재시도가 서울 API 호출을 두 배로 만든다(seoul-api-limits.md).
 */
import type { Options } from '@wdio/types';
import { browser } from '@wdio/globals';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { config as sharedConfig } from '../../../../e2e/config/wdio.shared.conf';

const udid = process.env.VERIFY_SIM_UDID ?? '5FB03952-6CD5-43F7-8EDB-D73319E39039';
const appiumPort = Number(process.env.VERIFY_APPIUM_PORT ?? '4723');
const outDir = process.env.VERIFY_OUT ?? join(process.cwd(), 'e2e/screenshots/verify');

const toFileSafe = (s: string): string => s.replace(/[/\\:*?"<>|\s]/g, '_');

export const config: Options.Testrunner = {
  ...sharedConfig,
  specs: [join(__dirname, 'specs/*.spec.ts')],
  specFileRetries: 0,
  reporters: ['spec'],
  port: appiumPort,
  services: [
    [
      'appium',
      {
        args: { address: '127.0.0.1', port: appiumPort },
        logPath: join(outDir, 'appium'),
      },
    ],
  ],
  capabilities: [
    {
      platformName: 'iOS',
      'appium:automationName': 'XCUITest',
      'appium:udid': udid,
      // drive.sh 가 simctl 에서 읽어 넘긴다. 틀리면 WDA 가 code 70 으로 실패한다.
      'appium:platformVersion': process.env.VERIFY_SIM_RUNTIME ?? '18.5',
      'appium:deviceName': 'iPhone 16 Pro',
      'appium:bundleId': 'com.livemetro.app',
      'appium:autoLaunch': false,
      'appium:noReset': true,
      'appium:newCommandTimeout': 240,
      'appium:wdaLaunchTimeout': 240000,
    },
  ],
  afterTest: async function (
    test: { parent?: string; title?: string },
    _context: unknown,
    { error }: { error?: Error }
  ): Promise<void> {
    if (!error) return;
    mkdirSync(outDir, { recursive: true });
    const name = toFileSafe(`FAIL-${test.parent ?? 'unknown'}-${test.title ?? 'unknown'}`);
    await browser.saveScreenshot(join(outDir, `${name}.png`));
  },
} as Options.Testrunner;
