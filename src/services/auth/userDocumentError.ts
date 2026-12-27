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
