/**
 * Type definitions for LiveMetro Cloud Functions
 */

// Request payload for the kakaoLogin callable (server-side Kakao token exchange).
// No auth required — this runs before the user has a Firebase session.
export interface KakaoLoginRequest {
  accessToken: string;
}

// Response from the kakaoLogin callable: a Firebase custom token to sign in with,
// plus a minimal profile echo (no email/photo — those live on the auth record).
export interface KakaoLoginResponse {
  token: string;
  profile: {
    nickname: string | null;
  };
}

// Response from the deleteAccount callable. The request carries no payload —
// the target uid is always the caller's own `request.auth.uid` — and the
// response carries no document body or step detail (PII / 내부 구조 비노출).
export interface DeleteAccountResponse {
  success: true;
}
