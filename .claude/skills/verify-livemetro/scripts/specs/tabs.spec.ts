/**
 * feature: tabs — features/tabs.md
 * 하단 탭 5개(홈/즐겨찾기/경로/제보/설정)를 차례로 눌러 각 화면 마커가 뜨는지 확인하고 홈으로 돌아온다.
 * 읽기 전용: 각 화면에서 추가·편집·토글 버튼은 누르지 않는다.
 */
import { expect } from '@wdio/globals';
import homePage from '../../../../../e2e/page-objects/home/home.page';
import favoritesPage from '../../../../../e2e/page-objects/favorites/favorites.page';
import { BasePage } from '../../../../../e2e/page-objects/base.page';
import { capture, requireSignedInMain, tapTab } from './support';

class TabScreenProbe extends BasePage {
  get routesScreen(): Promise<WebdriverIO.Element> {
    return this.$('routes-tab-screen');
  }
  get routeFromRow(): Promise<WebdriverIO.Element> {
    return this.$('search-bar-from-row');
  }
  get delayFeedHeaderTitle(): Promise<WebdriverIO.Element> {
    return this.$('delay-feed-header-title');
  }
  get settingsScreen(): Promise<WebdriverIO.Element> {
    return this.$('settings-screen');
  }
}
const probe = new TabScreenProbe();

describe('verify:tabs', () => {
  before(async () => {
    await requireSignedInMain();
  });

  it('tab-favorites: 즐겨찾기 화면(추가 버튼) 표시', async () => {
    await tapTab('즐겨찾기');
    await favoritesPage.waitForScreen();
    await expect(await favoritesPage.addButton).toBeDisplayed();
    await capture('tabs', '1-favorites');
  });

  it('tab-routes: 경로 검색 화면(출발역 입력 행) 표시', async () => {
    await tapTab('경로');
    await (await probe.routesScreen).waitForDisplayed({ timeout: 15000 });
    // 경로 탭은 이전 스크롤 위치를 유지해 출발역 행이 화면 밖일 수 있다 — 표시가 아니라 존재로 확인한다.
    await expect(await probe.routeFromRow).toExist();
    await capture('tabs', '2-routes');
  });

  it('tab-reports: 제보 피드 화면 표시', async () => {
    await tapTab('제보');
    await (await probe.delayFeedHeaderTitle).waitForDisplayed({ timeout: 15000 });
    await capture('tabs', '3-reports');
  });

  it('tab-settings: 설정 화면 표시', async () => {
    await tapTab('설정');
    await (await probe.settingsScreen).waitForDisplayed({ timeout: 15000 });
    await capture('tabs', '4-settings');
  });

  it('tab-home: 홈으로 복귀', async () => {
    await tapTab('홈');
    await homePage.waitForScreen();
    await expect(await homePage.screen).toBeDisplayed();
    await capture('tabs', '5-home');
  });
});
