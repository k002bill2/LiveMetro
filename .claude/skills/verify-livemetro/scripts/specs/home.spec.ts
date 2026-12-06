/**
 * feature: home — features/home.md
 * 로그인 세션 상태에서 홈이 상단 바·출퇴근 예측 카드·빠른 실행·주변 역 섹션을 보여 주는지.
 * 읽기 전용: 아무 카드도 누르지 않는다(역 상세 진입은 commuteLogs 쓰기를 일으킨다).
 */
import { expect } from '@wdio/globals';
import homePage from '../../../../../e2e/page-objects/home/home.page';
import { BasePage } from '../../../../../e2e/page-objects/base.page';
import { capture, requireSignedInMain, tapTab } from './support';

class HomeProbe extends BasePage {
  get topBar(): Promise<WebdriverIO.Element> {
    return this.$('home-top-bar');
  }
  get bell(): Promise<WebdriverIO.Element> {
    return this.$('home-top-bar-bell');
  }
  get quickActions(): Promise<WebdriverIO.Element> {
    return this.$('quick-actions-grid');
  }
  get quickRoute(): Promise<WebdriverIO.Element> {
    return this.$('quick-action-route');
  }
  /** 출퇴근 경로가 있으면 ml-hero-card, 없으면 placeholder 가 뜬다 — 둘 중 하나 */
  async heroVariant(): Promise<'ml-hero-card' | 'ml-hero-card-placeholder' | null> {
    if (await this.elementExists('ml-hero-card')) return 'ml-hero-card';
    if (await this.elementExists('ml-hero-card-placeholder')) return 'ml-hero-card-placeholder';
    return null;
  }
}
const probe = new HomeProbe();

describe('verify:home', () => {
  it('home-render: 상단 바·예측 카드·빠른 실행이 보인다', async () => {
    await requireSignedInMain();
    await tapTab('홈');
    await homePage.waitForScreen(20000);
    await expect(await probe.topBar).toBeDisplayed();
    await expect(await probe.bell).toBeDisplayed();
    const hero = await probe.heroVariant();
    process.stdout.write(`[verify] hero variant: ${hero}\n`);
    expect(hero).not.toBeNull();
    await expect(await probe.quickActions).toBeDisplayed();
    await expect(await probe.quickRoute).toBeDisplayed();
    await capture('home', '1-render');
  });

  it('home-stations: 스크롤하면 주변 역 섹션이 나온다', async () => {
    await homePage.scrollToElement('home-stations-section');
    await expect(await homePage.stationsSection).toBeDisplayed();
    await capture('home', '2-stations-section');
  });
});
