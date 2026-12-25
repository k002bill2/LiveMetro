/**
 * PRIVACY_POLICY.md는 앱 화면과 같은 원본(legalContent.ts)에서 생성한다.
 * 실패하면 `node scripts/generate-privacy-policy.cjs`를 실행해 다시 만든다.
 */
import * as fs from 'fs';
import * as path from 'path';

import { PRIVACY_POLICY_META, PRIVACY_SECTIONS } from '@/screens/settings/legalContent';
import { renderPrivacyPolicy } from '../scripts/generate-privacy-policy.cjs';

describe('PRIVACY_POLICY.md', () => {
  it('앱 방침 원본에서 생성한 내용과 같다 (다르면 node scripts/generate-privacy-policy.cjs 실행)', () => {
    const published = fs.readFileSync(path.join(__dirname, '../PRIVACY_POLICY.md'), 'utf8');

    expect(published).toBe(renderPrivacyPolicy(PRIVACY_POLICY_META, PRIVACY_SECTIONS));
  });
});
