import * as React from 'react';
import { SectionHeader } from 'livemetro-design';

export const TitleOnly = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><SectionHeader title="즐겨찾는 역" /></div>
);

export const WithSubtitle = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><SectionHeader title="즐겨찾는 역" subtitle="실시간 도착" /></div>
);

export const WithAction = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><SectionHeader title="주변 역" subtitle="현재 위치 기준" action={<span style={{ fontFamily: 'Pretendard-SemiBold', fontSize: 14, lineHeight: '20px', color: 'var(--primary-normal)' }}>전체 보기 ›</span>} /></div>
);
