/**
 * drive 스펙 공용 헬퍼 — 증거 저장, 전제 조건 확인, 하단 탭 이동. iOS·Android 공통.
 */
import { $, $$, browser } from '@wdio/globals';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

export const outDir = process.env.VERIFY_OUT ?? join(process.cwd(), 'e2e/screenshots/verify');

const APP_ID = 'com.livemetro.app';

/** 증거 파일 접두사 — iOS 는 기존 이름 그대로, Android 는 android- 를 붙여 같은 폴더에서 섞이지 않게 한다. */
function evidencePrefix(): string {
  return browser.isAndroid ? 'android-' : '';
}

/** 현재 화면 스크린샷과 페이지 소스(XML)를 [android-]<feature>-<step>.{png,xml} 로 저장한다. */
export async function capture(feature: string, step: string): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  const base = join(outDir, `${evidencePrefix()}${feature}-${step}`);
  await browser.saveScreenshot(`${base}.png`);
  writeFileSync(`${base}.xml`, await browser.getPageSource());
  process.stdout.write(`[verify] evidence ${base}.png\n`);
}

export type TabName = '홈' | '즐겨찾기' | '경로' | '제보' | '설정';

/** 화면 하단 이 비율 아래에 있는 텍스트만 탭 라벨로 본다(Android). */
const ANDROID_TAB_BAR_MIN_Y_RATIO = 0.85;

/**
 * Android 하단 탭. RN Navigation 은 "<탭>, tab, n of 5" 라벨을 iOS 에만 붙여 Android 탭 버튼엔 content-desc 가 없다.
 * 텍스트 "제보"·"경로" 는 홈 빠른 실행 버튼에도 있으므로, 같은 텍스트 중 화면 맨 아래(탭 바 영역)에 있는 것만 고른다.
 */
async function androidTabButton(name: TabName): Promise<WebdriverIO.Element | null> {
  const { height } = await browser.getWindowSize();
  const matches = await $$(`android=new UiSelector().text("${name}")`);
  let best: WebdriverIO.Element | null = null;
  let bestY = -1;
  for (const el of matches) {
    const { y } = await el.getLocation();
    if (y > bestY) {
      best = el;
      bestY = y;
    }
  }
  return best && bestY >= height * ANDROID_TAB_BAR_MIN_Y_RATIO ? best : null;
}

/**
 * iOS 하단 탭 버튼. label = "<탭>, tab, <n> of 5".
 * e2e 의 bottom-tab.component(라벨 정확 일치)는 iOS 에서 0건이고 "제보"는 홈 빠른 실행 버튼에 잘못 매칭된다.
 */
export function tabButton(name: TabName): ReturnType<typeof $> {
  return $(`-ios predicate string:label BEGINSWITH "${name}, tab,"`);
}

async function tabExists(name: TabName): Promise<boolean> {
  if (browser.isAndroid) return (await androidTabButton(name)) !== null;
  return (await tabButton(name)).isExisting();
}

export async function tapTab(name: TabName): Promise<void> {
  if (browser.isAndroid) {
    await browser.waitUntil(async () => (await androidTabButton(name)) !== null, {
      timeout: 10000,
      timeoutMsg: `하단 탭 '${name}' 이 화면 하단에 없다`,
    });
    const tab = await androidTabButton(name);
    if (!tab) throw new Error(`하단 탭 '${name}' 이 사라졌다`);
    await tab.click();
    return;
  }
  const tab = await tabButton(name);
  await tab.waitForDisplayed({ timeout: 10000 });
  await tab.click();
}

/**
 * Android 설치본은 마지막 화면(예: 역 상세 — 탭 바 없음)으로 복귀한다. 탭 바가 보일 때까지 시스템 뒤로 가기를 최대 3번 누른다.
 * 뒤로 가기는 화면을 닫기만 한다(역 상세의 commuteLogs 기록은 mount 시점이라 닫을 때는 쓰지 않는다).
 */
async function backToTabsAndroid(landing: WebdriverIO.Element): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const atBaseline = async (): Promise<boolean> => (await tabExists('홈')) || (await landing.isExisting());
    const settled = await browser
      .waitUntil(atBaseline, { timeout: 5000, interval: 500 })
      .then(() => true)
      .catch(() => false);
    if (settled) return;
    process.stdout.write('[verify] 하단 탭 바 없음 — 시스템 뒤로 가기\n');
    await capture('android-precondition', `back-${i + 1}`);
    await browser.back();
  }
}

/**
 * 로그인 세션의 메인 탭 화면(어느 탭이든)이어야 진행한다. Auth 랜딩이면 멈춘다 —
 * 둘러보기(익명 가입)는 운영 Firebase 쓰기라 자동으로 하지 않는다.
 */
export async function requireSignedInMain(timeout = 60000): Promise<void> {
  // iOS: 시뮬레이터 부팅 직후 첫 세션은 WDA 러너가 전면에 올라와 LiveMetro 를 백그라운드로 민다(autoLaunch:false 라
  // Appium 이 되돌리지 않는다). 실행 중인 앱을 전면으로만 올린다 — 프로세스가 살아 있으면 재시작하지 않아 Metro 연결이 유지된다.
  // Android(uiautomator2)는 같은 명령의 인자 이름이 appId 다.
  if (browser.isAndroid) {
    await browser.execute('mobile: activateApp', { appId: APP_ID });
  } else {
    await browser.execute('mobile: activateApp', { bundleId: APP_ID });
  }
  const landing = await $(browser.isAndroid ? 'android=new UiSelector().resourceId("auth-hero")' : '~auth-hero');
  if (browser.isAndroid) await backToTabsAndroid(landing);
  await browser.waitUntil(async () => (await tabExists('홈')) || (await landing.isExisting()), {
    timeout,
    timeoutMsg: `${timeout}ms 안에 탭 바도 auth-hero 도 보이지 않음 — launch 스크립트·doctor.sh 확인`,
  });
  if (!(await tabExists('홈'))) {
    throw new Error(
      'PRECONDITION: 로그인 세션 없음(Auth 랜딩). features/README.md 「기준 상태」 참고 — 둘러보기(익명 가입)는 운영 Firebase 쓰기라 승인 없이 실행하지 않는다.'
    );
  }
}
