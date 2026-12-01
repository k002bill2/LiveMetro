/**
 * StationDetail 헤더의 환승 노선 목록 도출 (순수 함수).
 */
import { normalizeSeoulLineId } from '@/utils/formatUtils';
import { hasLineBadge } from '@/components/design/LineBadge';

/**
 * Header badge ids (mapCacheService `lineIds`, LineBadge short keys) that
 * `normalizeSeoulLineId` does not cover — e.g. 선릉 `['2', '분당']`. Mapped to
 * the app's canonical line name so '분당' / '수인분당선' / realtime '1075'
 * compare equal.
 */
const HEADER_LINE_ALIASES: Readonly<Record<string, string>> = {
  '분당': '수인분당선',
  bd: '수인분당선',
  sb: '신분당선',
  '경의': '경의선',
  gj: '경의선',
  '공항': '공항철도',
  gx: '공항철도',
};

/** 비교·필터용 정규 노선 id. 즐겨찾기 키 계산에는 쓰지 않는다(기존 키 호환). */
export const canonicalLineId = (line: string): string => {
  const trimmed = line.trim();
  const alias = Object.prototype.hasOwnProperty.call(HEADER_LINE_ALIASES, trimmed)
    ? HEADER_LINE_ALIASES[trimmed]
    : undefined;
  return alias ?? normalizeSeoulLineId(trimmed);
};

/**
 * 헤더 노선 목록: route 노선 먼저, 나머지는 번들 데이터(seoulStations.json)
 * 순서. 번들에 역이 없을 때만 mapCacheService 메타 `lineIds`로 폴백한다.
 * 모든 id는 canonicalLineId로 정규화한 뒤 중복 제거한다. LineBadge가 라벨을 그리지
 * 못하는 노선(빈 탭)은 제외하되 route 노선 자신은 유지한다.
 */
export const buildStationHeaderLines = (
  routeLineId: string,
  bundleLineIds: readonly string[],
  metaLineIds: readonly string[],
): string[] => {
  const source = bundleLineIds.length > 0 ? bundleLineIds : metaLineIds;
  return [routeLineId, ...source]
    .map(canonicalLineId)
    .filter((id, idx, all) => id !== '' && all.indexOf(id) === idx)
    .filter((id, idx) => idx === 0 || hasLineBadge(id));
};
