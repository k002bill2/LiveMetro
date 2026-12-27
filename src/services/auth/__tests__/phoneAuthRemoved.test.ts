/**
 * 휴대전화 가입·로그인은 번호가 Google에 전달되는 문제로 없앴다.
 * 다시 넣으려면 개인정보처리방침과 동의 절차부터 새로 정해야 한다.
 */
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '../../..');
const REMOVED_APIS = /signInWithPhoneNumber|PhoneAuthProvider|RecaptchaVerifier/;

it('src에 Firebase 휴대전화 인증 API가 없다', () => {
  const sources = (fs.readdirSync(SRC, { recursive: true }) as string[])
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => path.join(SRC, name))
    .filter((filePath) => filePath !== __filename);

  expect(sources.length).toBeGreaterThan(100);
  expect(sources.filter((filePath) => REMOVED_APIS.test(fs.readFileSync(filePath, 'utf8')))).toEqual([]);
});
