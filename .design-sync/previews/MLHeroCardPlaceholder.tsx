import * as React from 'react';
import { MLHeroCardPlaceholder } from 'livemetro-design';

export const Default = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><MLHeroCardPlaceholder onPress={() => {}} /></div>
);

export const CustomCopy = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <MLHeroCardPlaceholder title="퇴근 경로 설정" message="퇴근 경로를 등록하면 오늘 예상 소요 시간을 알려드려요." ctaLabel="경로 등록하기" onPress={() => {}} />
  </div>
);
