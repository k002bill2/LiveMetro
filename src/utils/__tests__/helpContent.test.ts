/**
 * Help Content Tests
 */

import { PRIVACY_SECTIONS } from '@/screens/settings/legalContent';
import { FAQ_DATA, FAQ_CATEGORIES, SUPPORT_EMAIL, FAQItem } from '../helpContent';

describe('helpContent', () => {
  describe('FAQ_CATEGORIES', () => {
    it('should have all categories', () => {
      expect(FAQ_CATEGORIES).toContain('알림');
      expect(FAQ_CATEGORIES).toContain('즐겨찾기');
      expect(FAQ_CATEGORIES).toContain('위치 서비스');
      expect(FAQ_CATEGORIES).toContain('계정');
      expect(FAQ_CATEGORIES).toContain('기타');
    });

    it('should have 5 categories', () => {
      expect(FAQ_CATEGORIES).toHaveLength(5);
    });
  });

  describe('FAQ_DATA', () => {
    it('should be an array of FAQ items', () => {
      expect(Array.isArray(FAQ_DATA)).toBe(true);
      expect(FAQ_DATA.length).toBeGreaterThan(0);
    });

    it('should have valid FAQ structure', () => {
      FAQ_DATA.forEach((item: FAQItem) => {
        expect(item.id).toBeDefined();
        expect(item.category).toBeDefined();
        expect(item.question).toBeDefined();
        expect(item.answer).toBeDefined();
        expect(typeof item.id).toBe('string');
        expect(typeof item.question).toBe('string');
        expect(typeof item.answer).toBe('string');
      });
    });

    it('should have unique IDs', () => {
      const ids = FAQ_DATA.map(item => item.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(ids.length);
    });

    it('should have items for each category', () => {
      FAQ_CATEGORIES.forEach(category => {
        const items = FAQ_DATA.filter(item => item.category === category);
        expect(items.length).toBeGreaterThan(0);
      });
    });

    it('should have notification FAQs', () => {
      const notificationFAQs = FAQ_DATA.filter(item => item.category === '알림');
      expect(notificationFAQs.length).toBeGreaterThanOrEqual(3);
    });

    it('should have favorites FAQs', () => {
      const favoritesFAQs = FAQ_DATA.filter(item => item.category === '즐겨찾기');
      expect(favoritesFAQs.length).toBeGreaterThanOrEqual(2);
    });

    it('should have account FAQs', () => {
      const accountFAQs = FAQ_DATA.filter(item => item.category === '계정');
      expect(accountFAQs.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('계정 삭제 FAQ', () => {
    const answer = FAQ_DATA.find((item) => item.id === 'account-1')?.answer ?? '';

    it('앱 안의 실제 삭제 절차를 버튼 문구 순서대로 안내한다', () => {
      const steps = ['설정 탭', '"계정 삭제"', '"계속"', '"영구 삭제"'].map((s) => answer.indexOf(s));

      expect(steps).not.toContain(-1);
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
    });

    it('작성물과 내 제보에 달린 다른 이용자의 댓글이 함께 삭제된다고 안내한다', () => {
      expect(answer).toContain(
        '작성한 지연·혼잡도 제보와 댓글, 내 제보에 달린 다른 이용자의 댓글도 함께 영구 삭제됩니다',
      );
      expect(answer).not.toContain('익명');
      expect(answer).not.toContain('모든 데이터가 영구 삭제');
    });

    it('앱에서 삭제할 수 없을 때의 문의처로 이메일을 남긴다', () => {
      expect(answer).toMatch(new RegExp(`앱에서 삭제할 수 없.*${SUPPORT_EMAIL}`));
      expect(answer).toMatch(/문의해주세요\. 본인인지 확인한 뒤 처리합니다\.$/);
    });
  });

  describe('위치 권한 FAQ', () => {
    const answer = FAQ_DATA.find((item) => item.id === 'location-1')?.answer ?? '';

    it('GPS 좌표는 기기 안에서만 쓰고, 주변 역 이름은 외부로 나갈 수 있다고 안내한다', () => {
      expect(answer).toContain('GPS 좌표는 기기 안에서만 이용하며 서버로 보내지 않습니다');
      expect(answer).toMatch(/주변 역의 이름은[^\n]*전송될 수 있습니다/);
      expect(answer).not.toContain('위치 정보는 기기에만 저장');
    });

    it('방침에 없는 위치 이용 목적을 안내하지 않는다', () => {
      expect(answer).not.toMatch(/경로 분석|위치 기반 실시간 지연 알림/);
    });
  });

  describe('Support Info', () => {
    it('should have support email', () => {
      expect(SUPPORT_EMAIL).toBe('k002bill2@gmail.com');
    });

    it('FAQ와 처리방침 본문에 안내된 이메일은 외부 업체 문의처를 빼면 모두 SUPPORT_EMAIL이다', () => {
      const texts = [
        ...FAQ_DATA.map((item) => item.answer),
        ...PRIVACY_SECTIONS.flatMap((section) => section.body),
      ];
      const emails = texts.flatMap((text) => text.match(/[\w.+-]+@[\w-]+(?:\.[a-z]+)+/g) ?? []);

      const vendorEmails = ['secure@expo.dev', 'info@open-meteo.com', 'privacy@vercel.com'];
      const operatorEmails = emails.filter((email) => !vendorEmails.includes(email));

      expect(operatorEmails).toHaveLength(6);
      expect(new Set(operatorEmails)).toEqual(new Set([SUPPORT_EMAIL]));
    });  });
});
