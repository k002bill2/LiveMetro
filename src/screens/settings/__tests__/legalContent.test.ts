/**
 * 개인정보처리방침 원본의 내용 계약.
 * 문장 자체가 아니라, 빠지면 안 되는 항목과 다시 들어오면 안 되는 문구를 지킨다.
 */
import { SUPPORT_EMAIL } from '@/utils/helpContent';
import {
  LEGAL_EFFECTIVE_DATE,
  PRIVACY_POLICY_META,
  PRIVACY_SECTIONS,
  TERMS_OF_SERVICE_META,
  TERMS_SECTIONS,
} from '../legalContent';

const policyText = [
  PRIVACY_POLICY_META.intro,
  ...PRIVACY_SECTIONS.flatMap(({ title, body }) => [title, ...body]),
].join('\n');

const bodyOf = (title: string): string =>
  PRIVACY_SECTIONS.find((section) => section.title === title)?.body.join('\n') ?? '';

describe('개인정보처리방침 원본', () => {
  it('작성지침 13개 항목과 웹사이트 조항을 순서대로 담는다', () => {
    expect(PRIVACY_SECTIONS.map(({ title }) => title)).toEqual([
      '운영자와 적용 범위',
      '처리 목적과 항목',
      '간편 로그인으로 받는 정보',
      '보유 기간',
      '탈퇴와 파기 방법',
      '처리 위탁',
      '국외 이전',
      '제3자 제공과 외부 조회',
      '위치 정보',
      '안전성 확보 조치',
      '이용자의 권리와 연령',
      '자동 수집 장치',
      '보호책임자와 방침 변경',
      '웹사이트 이용',
    ]);
    expect(PRIVACY_SECTIONS.map(({ num }) => num)).toEqual(
      PRIVACY_SECTIONS.map((_, index) => `제 ${index + 1} 조`),
    );
  });

  it('한 조항 안에 같은 문장이 두 번 나오지 않는다 (화면의 React key)', () => {
    PRIVACY_SECTIONS.forEach(({ body }) => {
      expect(new Set(body).size).toBe(body.length);
    });
  });

  it.each([
    ['법인 표기', /주식회사|회사가|회사는|당사/],
    ['동의 간주', /간주/],
    ['해당 없는 법정 보관 기간', /전자상거래|통신비밀보호법|(?<!\d)[35]년|3개월/],
    ['없는 기능', /이미지|익명 사용 통계/],
    ['사실과 다른 위치 단정', /위치 정보는 [^\n]*서버로 전송되지 않/],
    ['내부 용어', /commuteLogs|commuteSettings|pushTokens|Firestore|SDK/],
  ])('%s 문구가 없다', (_label, pattern) => {
    expect(policyText).not.toMatch(pattern);
  });

  it('보호책임자 연락처는 이메일만 안내한다', () => {
    const contact = bodyOf('보호책임자와 방침 변경');

    expect(contact).toContain('강영환');
    expect(contact).toContain(SUPPORT_EMAIL);
    expect(contact).not.toContain('전화:');
  });

  it('탈퇴하면 작성물과 내 제보의 다른 이용자 댓글까지 삭제한다고 알린다', () => {
    const deletion = bodyOf('탈퇴와 파기 방법');

    expect(deletion).toMatch(/내가 쓴 제보와 댓글도[^\n]*영구 삭제/);
    expect(deletion).toMatch(/내 제보에 달린 다른 이용자의 댓글도[^\n]*영구 삭제/);
    expect(deletion).not.toContain('익명');
  });

  it('아직 없는 홈페이지를 언급하지 않고, 변경은 이 화면에서 알린다', () => {
    expect(policyText).not.toContain('홈페이지');
    expect(bodyOf('보호책임자와 방침 변경')).toContain(
      '중요한 변경은 시행 전에 이 화면에 새 버전과 시행일을 올려 알립니다. 동의가 필요한 변경은 별도로 동의를 받습니다.',
    );
  });

  it('국외 이전 국가와 백업 삭제 기한을 알린다', () => {
    expect(bodyOf('국외 이전')).toContain('미국');
    expect(bodyOf('보유 기간')).toContain('최대 180일');
  });

  it('외부 업체 두 곳의 문의처를 국외 이전 조항에서 안내한다', () => {
    const transfer = bodyOf('국외 이전');

    expect(transfer).toContain('https://support.google.com/cloud/contact/dpo');
    expect(transfer).toContain('secure@expo.dev');  });

  it('서버 실행 기록에 이용자 번호가 남고 30일 동안 보관한다고 알린다', () => {
    expect(bodyOf('보유 기간')).toMatch(/서버 실행 기록[^\n]*이용자 번호[^\n]*30일/);
    expect(bodyOf('국외 이전')).toMatch(/서버 실행 기록[^\n]*특정 국가로 한정되지 않/);
  });

  it.each([
    ['Google의 전화번호 보관 기간', '제3자 제공과 외부 조회', /이전 버전에서 휴대전화 인증을 이용했다면 전화번호[^\n]*일시적으로[^\n]*보관 기간은 운영자가 확인하지 못했습니다/],
  ])('찾지 못한 값(%s)은 운영자가 확인하지 못했다고 알린다', (_label, title, pattern) => {
    expect(bodyOf(title)).toMatch(pattern);
  });

  it('찾지 못한 값을 업체가 공개하지 않는다고 단정하지 않는다', () => {
    expect(policyText).not.toMatch(/공개하지 않/);
    expect(bodyOf('국외 이전')).toMatch(/Expo는[^\n]*필요한 기간 동안만 보관한다고 밝히고/);
  });

  it('지연 제보에 이름이 어떻게 보이는지, 이전 제보에는 이름이 남을 수 있음을 알린다', () => {
    const items = bodyOf('처리 목적과 항목');

    expect(items).toMatch(/익명으로 제보[^\n]*켜면 이름의 첫 글자만[^\n]*끄면 프로필 이름이 표시됩니다/);
    expect(items).toMatch(/이전 버전에서 올린 제보에는 이름이 그대로 남아 있을 수 있습니다/);
    expect(items).toMatch(/혼잡도 제보\(선택\): (?![^\n]*이름)/);
  });

  it('푸시 토큰은 로그아웃하거나 알림을 꺼도 남는다고 알린다', () => {
    const retention = bodyOf('보유 기간');

    expect(retention).toMatch(/푸시 토큰[^\n]*로그아웃하거나 알림을 꺼도 자동으로 지워지지 않습니다/);
    expect(retention).not.toContain('쓸 수 없다고 확인된 토큰');
  });

  it('지연 제보 남용 방지용 횟수 기록의 항목과 보유 기간을 알린다', () => {
    expect(bodyOf('처리 목적과 항목')).toMatch(
      /지연 제보 남용 방지: 이용자 번호, 최근 제보 시간대의 시작 시각, 그 시간대의 제보 횟수, 마지막 제보를 구분하는 값/,
    );
    expect(bodyOf('보유 기간')).toMatch(/지연 제보 횟수 기록: 탈퇴할 때까지 보관합니다/);
  });

  it('저장되지 않는 의견 보내기를 수집·보관 항목으로 적지 않는다', () => {
    expect(policyText).not.toMatch(/의견|진단 정보/);
  });

  it('QR 코드와 그 업체를 언급하지 않는다', () => {
    expect(policyText).not.toMatch(/QR|foundata|goqr|qrserver/i);
  });

  it('날씨 업체의 운영 주체, 전달 지역, IP 처리를 제8조에서 알리고 서버 국가는 단정하지 않는다', () => {
    const external = bodyOf('제3자 제공과 외부 조회');

    expect(external).toMatch(/스위스[^\n]*OpenMeteo GmbH\(info@open-meteo\.com\)[^\n]*유럽과 북미의 서버/);
    expect(external).toMatch(/구체적인 국가는 운영자가 확인하지 못했습니다/);
    expect(external).toMatch(/서울시청 위치를 보내지만 접속 IP 주소는 전달됩니다/);
    expect(external).toMatch(/서버 관리와 오용 방지[^\n]*IP 주소를 수집할 수 있고 로그 파일을 90일 뒤 삭제한다고 밝히고/);
  });

  it('날씨 업체로의 국외 전달은 국외 이전 조항에서 가리키기만 하고, 처리 위탁에는 넣지 않는다', () => {
    const transfer = bodyOf('국외 이전');

    expect(transfer).toMatch(/날씨를 조회할 때도 접속 IP 주소가 국외로 전달됩니다[^\n]*제8조에서 설명합니다/);
    expect(transfer).not.toMatch(/OpenMeteo|open-meteo|90일/);
    expect(bodyOf('처리 위탁')).not.toMatch(/open-?meteo/i);
  });

  it.each([
    ['접속 IP와 정상 앱 확인 정보', '처리 목적과 항목', /접속 IP 주소[^\n]*정상 앱인지 확인하는 정보/],
    ['즐겨찾기의 출퇴근 역 표시와 알림 여부', '처리 목적과 항목', /즐겨찾기: [^\n]*출퇴근 역 표시[^\n]*알림을 받을지 여부/],
    ['둘러보기 이용자의 서버 저장', '처리 목적과 항목', /둘러보기[^\n]*즐겨찾기[^\n]*아래 항목도 서버에 저장/],
    ['Expo가 받는 기기 값', '국외 이전', /Expo가 받는 정보: [^\n]*기기 알림 토큰[^\n]*식별값/],
    ['즐겨찾기 역 기록의 시간대 조건', '처리 목적과 항목', /출퇴근 시간대에 출퇴근 역으로 표시한 즐겨찾기 역의 상세 화면/],
    ['탈퇴 뒤에도 남는 정보', '탈퇴와 파기 방법', /백업, 서버 실행 기록, 접속 IP 주소, 이메일 문의는 제4조의 기간이 지나면 지워집니다\. Google이 따로 보관하는 휴대전화번호는 제8조에서 설명합니다/],
    ['다른 기기에 남는 정보', '탈퇴와 파기 방법', /탈퇴를 진행한 기기에 저장한 로그인 정보[^\n]*다른 기기에 저장된 정보는 자동으로 지워지지 않습니다/],
    ['탈퇴해도 기기에 남는 파일과 예약', '탈퇴와 파기 방법', /음성 설정은 기기에 남습니다\. 만들어 둔 지연증명서 PDF 파일과 조회한 역의 시간표 저장본은 탈퇴해도 기기에 남습니다\./],
    ['외부 업체에 남는 정보', '탈퇴와 파기 방법', /^Expo에 이미 보낸 정보의 보유 기간은 제7조에서 설명합니다/m],
    ['서울시 조회의 암호화되지 않은 통신', '제3자 제공과 외부 조회', /서울시[^\n]*암호화되지 않은 통신/],
  ])('%s을(를) 알린다', (_label, title, pattern) => {
    expect(bodyOf(title)).toMatch(pattern);
  });

  it('이전 방침 네 가지를 실제 본문이 있는 주소로 연결한다', () => {
    const history = bodyOf('보호책임자와 방침 변경');
    const base = 'https://github.com/k002bill2/LiveMetro/blob/8ba583e879d65e5468bdbe1a92906486e0f11858';

    expect(history).toMatch(/3\.2\(2025년 11월 1일\)\. 앱 소스 파일의 앞부분에 있습니다/);
    expect(history).toContain(`${base}/src/screens/settings/legalContent.ts`);
    expect(history).toContain(`${base}/PRIVACY_POLICY.md`);
    expect(history).toMatch(
      /4\.1\(2026년 12월 27일\)\. https:\/\/github\.com\/k002bill2\/LiveMetro\/blob\/a9a12cae9e96ac1f38a037e4322332149ea32976\/PRIVACY_POLICY\.md/,
    );
    expect(history).toMatch(
      /4\.0\(2026년 12월 26일\)\. https:\/\/github\.com\/k002bill2\/LiveMetro\/blob\/6f285a43da6bc05bd7cbb467e2ed1d3ce858fa1d\/PRIVACY_POLICY\.md/,
    );
  });

  it('없앤 휴대전화 가입, 인증번호, reCAPTCHA를 안내하지 않는다', () => {
    expect(policyText).not.toMatch(/reCAPTCHA|_GRECAPTCHA|인증번호|인증 문자|휴대전화 가입과 로그인|휴대전화 가입 화면|이메일, 휴대전화/);
    expect(bodyOf('보호책임자와 방침 변경').split('\n')).toContain(
      '4.1 버전에서 바뀐 내용: 휴대전화 가입을 없애고 관련 설명을 고쳤습니다.',
    );
  });

  it('4.2 버전으로 앱과 웹사이트에 함께 적용한다고 알린다', () => {
    expect(PRIVACY_POLICY_META.version).toBe('4.2');
    expect(bodyOf('운영자와 적용 범위').split('\n')).toContain(
      '이 방침은 LiveMetro 앱과 livemetro.kr 웹사이트에 적용합니다. 웹사이트에서 처리하는 정보는 제14조에서 설명합니다.',
    );
    expect(bodyOf('국외 이전').split('\n').at(-1)).toBe(
      '웹사이트에 접속할 때의 국외 처리는 제14조에서 설명합니다.',
    );
    expect(bodyOf('보호책임자와 방침 변경')).toMatch(/4\.2 버전에서 바뀐 내용: [^\n]*\n4\.1 버전에서 바뀐 내용: /);
  });

  it('제14조에서 웹사이트 접속 정보의 처리 업체, 항목, 국가, 보유 기간, 연락처를 알린다', () => {
    const website = PRIVACY_SECTIONS.at(-1);
    const text = website?.body.join('\n') ?? '';

    expect(website?.num).toBe('제 14 조');
    expect(website?.title).toBe('웹사이트 이용');
    expect(website?.body).toHaveLength(8);
    expect(text).toMatch(/Vercel Inc\.\(미국\)가 접속 IP 주소/);
    expect(text).toMatch(/처리 국가: 서울을 포함한[^\n]*미국에 있습니다/);
    expect(text).toMatch(/보유 기간: [^\n]*1시간에서 30일[^\n]*확인하지 못했습니다/);
    expect(text).toContain('privacy@vercel.com');
  });

  it('쿠키는 웹사이트에 없다는 설명에서만 언급한다', () => {
    const cookieLines = policyText.split('\n').filter((line) => line.includes('쿠키'));

    expect(cookieLines).toEqual([
      'livemetro.kr 웹사이트에는 로그인, 입력란, 쿠키, 이용 행태 분석 도구가 없습니다.',
    ]);
  });

  it('이메일 삭제 요청 바로 다음에 본인 확인과 둘러보기·이메일 없는 Kakao 계정의 삭제 방법을 알린다', () => {
    const deletion = bodyOf('탈퇴와 파기 방법').split('\n');
    const request = deletion.indexOf(`앱을 쓸 수 없으면 ${SUPPORT_EMAIL}으로 삭제를 요청할 수 있습니다.`);

    expect(request).toBeGreaterThan(-1);
    expect(deletion[request + 1]).toBe(
      '이메일로 삭제를 요청하면 본인인지 확인한 뒤 처리합니다. 둘러보기 계정과 이메일 주소를 등록하지 않은 Kakao 계정은 이메일로 본인인지 확인하기 어려우므로 앱에서 직접 삭제해 주세요.',
    );
  });

  it('문의 이메일 보관 기간과 Google 계약 법인을 알린다', () => {
    expect(bodyOf('보유 기간')).toContain(
      '이메일 문의: 답변을 마친 뒤 6개월 동안 보관하고 삭제합니다. 법령에 따라 더 보관해야 하면 그 기간 동안 보관합니다.',
    );
    expect(bodyOf('처리 위탁')).toContain(
      'Google Cloud Korea LLC(Google Asia Pacific Pte. Ltd. 및 그 계열사 포함)',
    );
  });

  it('웹 삭제 요청과 이전 버전 휴대전화 인증의 사실 설명을 둔다', () => {
    expect(bodyOf('탈퇴와 파기 방법').split('\n')).toContain(
      `앱을 쓸 수 없으면 ${SUPPORT_EMAIL}으로 삭제를 요청할 수 있습니다.`,
    );
    expect(bodyOf('제3자 제공과 외부 조회').split('\n')).toContain(
      '이전 버전에서 휴대전화 인증을 이용했다면 전화번호가 Google에 전송되었습니다. Google은 이 번호를 인증 처리 외에 자사 서비스 전반의 스팸과 악용을 막는 데에도 일시적으로 보관하고 이용합니다. 구체적인 보관 기간은 운영자가 확인하지 못했습니다.',
    );
  });

  it('Kakao 로그인의 필수 국외 이전 동의와 화면에 표시되는 법인을 알린다', () => {
    expect(bodyOf('국외 이전')).toMatch(
      /Kakao 로그인[^\n]*국외 이전 동의를 필수로[^\n]*미국 데이터센터를 운영하는 Google LLC[^\n]*Google Cloud Korea LLC/,
    );
  });

  it('Kakao 프로필 사진 주소는 선택 동의한 경우에만 받는다고 알린다', () => {
    expect(bodyOf('간편 로그인으로 받는 정보')).toMatch(
      /Kakao 로그인:[^\n]*프로필 사진 주소는[^\n]*선택 동의한 경우에만/,
    );
  });

  it('주변 역 이름이 외부로 나갈 수 있음을 알린다', () => {
    expect(bodyOf('위치 정보')).toMatch(/역의 이름은[^\n]*전송될 수 있습니다/);
  });
});

describe('이용약관 원본', () => {
  const termsText = [
    TERMS_OF_SERVICE_META.intro,
    ...TERMS_SECTIONS.flatMap(({ title, body }) => [title, ...body]),
  ].join('\n');

  it('운영자를 개인으로 표기하고 법인 표기를 쓰지 않는다', () => {
    expect(termsText).toContain('강영환(이하 "운영자")');
    expect(termsText).not.toMatch(/주식회사|회사/);
  });

  it('없는 공지 기능을 약속하지 않고, 불리한 변경의 이메일 통지와 법령상 통지를 알린다', () => {
    expect(termsText).not.toMatch(/앱 내 공지|이메일 등으로 개별 통지/);
    expect(TERMS_SECTIONS[2]?.body).toContain(
      '이용자에게 불리한 변경은 시행일 30일 이전부터 이 화면에 공지하고, 이메일 주소가 등록된 회원에게는 이메일로도 개별 통지합니다. 법령에 따라 개별 통지가 필요한 변경은 법령이 정한 방법으로 따로 알립니다.',
    );
    expect(termsText).not.toContain('휴대전화');
    expect(termsText).toMatch(/법령에 따라 개별 통지가 필요한 변경은/);
  });

  it('동의한 것으로 간주한다고 쓰지 않고 가입 방법별 동의 방식을 안내한다', () => {
    expect(TERMS_OF_SERVICE_META.intro).not.toContain('간주');
    expect(TERMS_OF_SERVICE_META.intro).toContain(
      '이메일, Kakao, Google, Apple로 가입할 때는 이용약관 항목에 직접 체크해 동의합니다. 둘러보기를 이용할 때는 로그인 화면의 안내를 확인하고 계속 진행하면 본 약관에 동의하게 됩니다.',
    );
    expect(TERMS_OF_SERVICE_META.intro).not.toContain('이메일, Kakao로 가입할 때');
    expect(TERMS_OF_SERVICE_META.intro).not.toContain('Google이나 Apple로 로그인하거나');
  });
});

describe('개정일·시행일과 빈칸', () => {
  const documentText = (
    meta: typeof PRIVACY_POLICY_META,
    sections: typeof PRIVACY_SECTIONS,
  ): string =>
    [meta.intro, meta.lastUpdated, ...sections.flatMap(({ title, body }) => [title, ...body])].join(
      '\n',
    );

  it.each([
    ['방침', documentText(PRIVACY_POLICY_META, PRIVACY_SECTIONS)],
    ['약관', documentText(TERMS_OF_SERVICE_META, TERMS_SECTIONS)],
  ])('%s에 빈칸 표시가 남아 있지 않다', (_label, text) => {
    expect(text).not.toContain('[공개 전');
    expect(text).not.toContain('[확인 필요');
  });

  it('최종 개정일과 시행일을 나눠 적는다', () => {
    expect(PRIVACY_POLICY_META.lastUpdated).toBe('2026년 12월 28일');
    expect(TERMS_OF_SERVICE_META.lastUpdated).toBe('2026년 12월 28일');
    expect(LEGAL_EFFECTIVE_DATE).toBe('2027년 1월 4일');
  });

  it('방침 제1조와 약관 제3조에 시행일이 보인다', () => {
    expect(PRIVACY_SECTIONS[0]?.body).toContain('시행일: 2027년 1월 4일');
    expect(TERMS_SECTIONS[2]?.num).toBe('제 3 조');
    expect(TERMS_SECTIONS[2]?.body[0]).toBe('이 약관의 시행일: 2027년 1월 4일');
  });
});

describe('가입 수단별 동의 방식', () => {
  it('방침은 휴대전화번호를 새로 받지 않고 기존 계정의 번호는 탈퇴할 때 지운다고 안내한다', () => {
    expect(bodyOf('처리 목적과 항목').split('\n')).toContain(
      '휴대전화번호: 새로 받지 않습니다. 이전 버전에서 휴대전화로 가입한 계정에는 번호가 남아 있으며, 탈퇴하면 계정과 함께 삭제합니다.',
    );
    expect(policyText).not.toMatch(/통신사|생년월일/);
  });

  // RootNavigator는 이메일이 없는 계정(Kakao)을 체크 화면(SignupStep2)으로 보낸다.
  it('방침은 Kakao·Google·Apple 가입에서도 만 14세 이상인지 체크한다고 안내한다', () => {
    const body = PRIVACY_SECTIONS.flatMap((section) => section.body).join('\n');
    expect(body).toContain('이메일, Kakao, Google, Apple로 가입할 때 만 14세 이상인지 직접 체크하도록 합니다');
    expect(body).not.toContain('이메일, Kakao로 가입할 때');
  });

  it('4.2 변경 설명에 Google, Apple 가입의 연령 확인을 담는다', () => {
    const history = bodyOf('보호책임자와 방침 변경').split('\n');
    expect(history).toContain(
      '4.2 버전에서 바뀐 내용: 웹사이트를 적용 범위에 넣고, 이메일로 삭제를 요청할 때의 본인 확인과 Google, Apple 가입의 연령 확인을 설명했습니다.',
    );
    expect(history).not.toContain(
      '4.2 버전에서 바뀐 내용: 웹사이트를 적용 범위에 넣고, 이메일로 삭제를 요청할 때의 본인 확인을 설명했습니다.',
    );
  });
});
