import type { User } from '@/models/user';

/**
 * 출퇴근 설정의 「출퇴근 시간 예측」 스위치 판정 — 기록 기반 예측을 쓰는 모든 화면의 단일 소스.
 * 값이 없으면(기존 사용자·로그아웃) 켜짐이고, 명시적 `false`만 꺼짐이다.
 */
export const isCommutePredictionEnabled = (
  user: Pick<User, 'preferences'> | null | undefined,
): boolean => user?.preferences?.commuteSchedule?.smartFeatures?.mlPredictionEnabled !== false;

/** 예측이 꺼졌을 때 기록 기반 문구를 대신하는 라벨. */
export const ROUTE_BASED_ESTIMATE_LABEL = '경로 기준 예상';
