/**
 * drive 스펙 공용 헬퍼 — 증거 저장, 전제 조건 확인, 하단 탭 이동.
 */
import { $, browser } from '@wdio/globals';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

export const outDir = process.env.VERIFY_OUT ?? join(process.cwd(), 'e2e/screenshots/verify');

/** 현재 화면 스크린샷과 페이지 소스(XML)를 <feature>-<step>.{png,xml} 로 저장한다. */
export async function capture(feature: string, step: string): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  const base = join(outDir, `${feature}-${step}`);
  await browser.saveScreenshot(`${base}.png`);
  writeFileSync(`${base}.xml`, await browser.getPageSource());
  process.stdout.write(`[verify] evidence ${base}.png\n`);
}

export type TabName = '홈' | '즐겨찾기' | '경로' | '제보' | '설정';

/**
 * iOS 하단 탭 버튼. label = "<탭>, tab, <n> of 5".
 * e2e 의 bottom-tab.component(라벨 정확 일치)는 iOS 에서 0건이고 "제보"는 홈 빠른 실행 버튼에 잘못 매칭된다.
 */
export function tabButton(name: TabName): ReturnType<typeof $> {
  return $(`-ios predicate string:label BEGINSWITH "${name}, tab,"`);
}

export async function tapTab(name: TabName): Promise<void> {
  const tab = await tabButton(name);
  await tab.waitForDisplayed({ timeout: 10000 });
  await tab.click();
}

/**
 * 로그인 세션의 메인 탭 화면(어느 탭이든)이어야 진행한다. Auth 랜딩이면 멈춘다 —
 * 둘러보기(익명 가입)는 운영 Firebase 쓰기라 자동으로 하지 않는다.
 */
export async function requireSignedInMain(timeout = 60000): Promise<void> {
  // 시뮬레이터 부팅 직후 첫 세션은 WDA 러너가 전면에 올라와 LiveMetro 를 백그라운드로 민다(autoLaunch:false 라
  // Appium 이 되돌리지 않는다). 실행 중인 앱을 전면으로만 올린다 — 프로세스가 살아 있으면 재시작하지 않아 Metro 연결이 유지된다.
  await browser.execute('mobile: activateApp', { bundleId: 'com.livemetro.app' });
  const tabBar = await tabButton('홈');
  const landing = await $('~auth-hero');
  await browser.waitUntil(async () => (await tabBar.isExisting()) || (await landing.isExisting()), {
    timeout,
    timeoutMsg: `${timeout}ms 안에 탭 바도 auth-hero 도 보이지 않음 — launch-ios.sh·doctor.sh 확인`,
  });
  if (!(await tabBar.isExisting())) {
    throw new Error(
      'PRECONDITION: 로그인 세션 없음(Auth 랜딩). features/README.md 「기준 상태」 참고 — 둘러보기(익명 가입)는 운영 Firebase 쓰기라 승인 없이 실행하지 않는다.'
    );
  }
}
