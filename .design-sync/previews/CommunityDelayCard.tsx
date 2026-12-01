import * as React from 'react';
import { CommunityDelayCard } from 'livemetro-design';

export const VerifiedReport = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommunityDelayCard line="2" title="강남역 신호장애" description="교대~강남 구간 약 5분 정차 중" verified timestampLabel="12분 전" confirmCount={47} onPress={() => {}} /></div>
);

export const UnverifiedReport = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommunityDelayCard line="9" title="여의도역 혼잡으로 무정차 통과" description="급행 열차 1대 무정차 통과" timestampLabel="3분 전" confirmCount={5} onPress={() => {}} /></div>
);

export const TitleOnly = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommunityDelayCard line="4" title="사당역 출입문 고장" /></div>
);
