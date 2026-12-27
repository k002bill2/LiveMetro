# 약관 변경 이메일 통지 운영

`sendLegalNotices`(Cloud Functions, 매일 오전 10시 KST)가 `functions/src/legalNotices/notices.ts`의 통지를 이메일이 등록된 회원에게 한 통씩 보낸다. 약관 제3조의 "불리한 변경은 이메일로도 알린다"는 약속을 지키는 장치다.

## 통지 추가

1. `functions/src/legalNotices/notices.ts`의 `LEGAL_NOTICES`에 항목을 추가한다.
   - `publishedAt`은 병합해 배포되는 날, `effectiveDate`는 그보다 30일 이상 뒤로 잡는다. 둘 다 KST 날짜다.
   - 10시 이후에 배포되면 첫 발송은 다음 날이다. 30일을 채우려면 여유를 하루 이상 둔다.
   - `id`는 게시한 뒤 바꾸지 않는다. 바꾸면 모두에게 다시 발송된다.
2. 약관이면 `functions/src/legalNotices/termsVersions.ts`에 새 버전과 `isAdverse: true`, 근거를 추가한다.
3. 병합한다. 배포와 발송은 자동이다. 보낸 항목은 목록에 남겨 둔다.

대상은 게시일까지 가입했고 이메일이 있으며 비활성이 아닌 계정이다. 하루에 서버로 300통까지 시도하고 나머지는 다음 날 잇는다. 아직 시도하지 않은 회원이 먼저이고, 그다음은 마지막 시도가 오래된 순서다.

## 처음 켜기

비밀번호는 저장소, `.env`, 채팅에 쓰지 않는다. 아래 명령을 실행하면 값을 묻는다. Gmail은 2단계 인증을 켠 계정의 앱 비밀번호를 쓴다.

```
firebase functions:secrets:set LEGAL_SMTP_PASSWORD
```

**이 비밀값이 없으면 `off`여도 Functions 배포 전체가 실패한다.** 이 기능을 병합하기 전에 등록한다. 값을 바꾼 뒤에는 다시 배포해야 반영된다.

나머지 설정은 `.github/workflows/firebase-deploy.yml`의 "Provision Functions params" 단계에 있다.

| 키 | 값 |
|---|---|
| `LEGAL_NOTICE_MODE` | `off` · `test` · `live`. 그 밖의 값은 `off`로 처리하고 오류 로그를 남긴다 |
| `LEGAL_NOTICE_TEST_RECIPIENT` | `test`에서 받을 주소 하나 |
| `LEGAL_SMTP_HOST`, `LEGAL_SMTP_PORT` | 465는 처음부터 TLS, 그 밖의 포트는 STARTTLS를 강제한다 |
| `LEGAL_SMTP_USER`, `LEGAL_SMTP_FROM` | 로그인 계정과 보내는 주소 |

## off → test → live

워크플로 파일만 바꾼 병합은 자동 배포를 일으키지 않는다. 병합한 뒤 Actions의 "Firebase Deploy"를 직접 실행한다(Run workflow).

1. `test`로 바꾸고 계정, 보내는 주소, 받을 주소를 채워 배포한다.
2. 다음 오전 10시를 기다리거나 바로 한 번 실행한다.
   ```
   gcloud scheduler jobs run firebase-schedule-sendLegalNotices-asia-northeast3 --location=asia-northeast3
   ```
3. 메일을 확인한다. 통지 목록이 비어 있으면 제목이 `[테스트]`로 시작하는 예시가 온다. 같은 통지는 한 번만 온다. 다시 받으려면 Firestore 콘솔에서 `legalNoticeTestDeliveries`의 해당 문서를 지운다.
4. `live`로 바꿔 배포한다. 그 뒤로는 통지를 추가할 때마다 자동으로 발송된다.

## 실패 확인

```
firebase functions:log --only sendLegalNotices
```

로그에는 통지 id, 건수, 오류 코드만 남는다.

| 로그 | 뜻과 할 일 |
|---|---|
| `mode is off, notices are waiting` | 보낼 통지가 있는데 꺼져 있다. `live`로 바꾼다 |
| `SMTP settings are incomplete` | `invalid`에 나온 설정을 채운다 |
| `mail server unavailable, run stopped` | 로그인·연결·TLS·보내는 주소 문제. `EAUTH`면 비밀번호를 다시 등록하고 배포한다. `EENVELOPE`면 `LEGAL_SMTP_FROM`을 확인한다. 시도 횟수는 줄지 않고 다음 날 다시 보낸다 |
| `address rejected` | 주소 형식이 잘못됐거나 서버가 주소를 영구 거절했다. 시도 1번으로 세고 다음 회원으로 넘어간다 |
| `message refused` | 서버가 메일을 영구 거절했다(내용, 하루 한도). 시도 1번으로 세고 다음 회원으로 넘어간다 |
| `mail put off by the server` | 서버가 주소나 메일을 일시 거절했다(4xx). 시도 횟수는 줄지 않는다. 다음 회원으로 넘어가고 다른 날 다시 보낸다 |
| `mails refused in a row, run stopped` | `message refused`나 `mail put off by the server`가 연속 3번 나와 그날 발송을 멈췄다. 하루 한도와 메일 내용을 확인한다. 다음 날은 다른 회원부터 보낸다 |
| `some members could not be reached` | 3번 실패한 주소가 있다. 그 회원에게는 더 보내지 않는다 |
| `already in effect with members not told` | 시행일이 지났는데 못 받은 회원이 있다. 30일 동안 매일 남는다. 시행일을 미룰지 따로 알릴지 운영자가 정한다 |

`sent`는 SMTP 서버가 메일을 받았다는 뜻이다. 그 뒤 반송된 메일은 보내는 주소의 받은편지함에서 확인한다.

## 급히 멈추기

가장 빠른 방법은 예약을 멈추는 것이다. 이미 실행 중인 발송은 끝까지 간다.

```
gcloud scheduler jobs pause firebase-schedule-sendLegalNotices-asia-northeast3 --location=asia-northeast3
```

다시 켤 때는 `pause`를 `resume`으로 바꾼다. 오래 멈추려면 `LEGAL_NOTICE_MODE=off`로 바꿔 배포한다.

## 중복 가능성

SMTP 서버가 메일을 받은 직후, 기록을 남기기 전에 작업이 끊기면 같은 메일이 한 번 더 갈 수 있다. 법적 안내는 누락보다 중복이 낫다고 정했다. 같은 회원의 같은 통지는 Message-ID가 같아 일부 메일 앱은 하나로 묶는다.
