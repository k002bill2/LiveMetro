/**
 * The account was created, but its user document could not be loaded or created.
 * The signup itself must not be reported as failed.
 */
export class UserDocumentError extends Error {
  constructor() {
    super('계정은 만들어졌지만 정보를 불러오지 못했습니다. 잠시 후 이메일로 로그인해 주세요.');
    this.name = 'UserDocumentError';
    Object.setPrototypeOf(this, UserDocumentError.prototype);
  }
}

/** The sign-in worked, but its user document could not be loaded. Signing in again retries. */
export class UserLoadError extends Error {
  constructor() {
    super('계정 정보를 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
    this.name = 'UserLoadError';
    Object.setPrototypeOf(this, UserLoadError.prototype);
  }
}
