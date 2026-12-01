import * as React from 'react';
import { CommuteRouteCardPlaceholder } from 'livemetro-design';

export const Default = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommuteRouteCardPlaceholder onPress={() => {}} /></div>
);

export const CustomCopy = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <CommuteRouteCardPlaceholder title="오늘의 퇴근 경로" message="퇴근 경로를 등록하면 출발 시각과 환승 정보를 한눈에 볼 수 있어요." ctaLabel="퇴근 경로 등록" onPress={() => {}} />
  </div>
);
