#!/usr/bin/env node
/**
 * PRIVACY_POLICY.md 생성기.
 *
 * 개인정보처리방침의 원본은 src/screens/settings/legalContent.ts 하나다.
 * 원본을 고친 뒤 실행한다:
 *   node scripts/generate-privacy-policy.cjs
 *
 * 원본과 PRIVACY_POLICY.md가 다르면 __tests__/privacyPolicyDoc.test.ts가 실패한다.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_PATH = path.join(ROOT, 'src/screens/settings/legalContent.ts');
const OUTPUT_PATH = path.join(ROOT, 'PRIVACY_POLICY.md');

/** @param {{ version: string, lastUpdated: string, intro: string }} meta */
const renderPrivacyPolicy = (meta, sections) =>
  [
    '<!-- 자동 생성 파일입니다. 직접 고치지 마세요. 원본: src/screens/settings/legalContent.ts / 생성: node scripts/generate-privacy-policy.cjs -->',
    '# 개인정보처리방침',
    `버전 ${meta.version} · 최종 개정 ${meta.lastUpdated}`,
    meta.intro,
    ...sections.flatMap(({ num, title, body }) => [
      `## ${num} ${title}`,
      body.map((paragraph) => `- ${paragraph}`).join('\n'),
    ]),
  ].join('\n\n') + '\n';

/** 저장소의 babel 설정(@/ 별칭 포함)으로 .ts 원본을 그대로 읽는다. */
const loadSource = () => {
  const { transformFileSync } = require('@babel/core');
  require.extensions['.ts'] = (module, filename) => {
    module._compile(transformFileSync(filename, { cwd: ROOT }).code, filename);
  };
  return require(SOURCE_PATH);
};

if (require.main === module) {
  const { PRIVACY_POLICY_META, PRIVACY_SECTIONS } = loadSource();
  fs.writeFileSync(OUTPUT_PATH, renderPrivacyPolicy(PRIVACY_POLICY_META, PRIVACY_SECTIONS));
  console.log(`generated ${path.relative(ROOT, OUTPUT_PATH)}`);
}

module.exports = { renderPrivacyPolicy };
