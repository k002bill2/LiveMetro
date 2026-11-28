import * as React from 'react';
import { Pill } from 'livemetro-design';

export const Tones = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <Pill tone="neutral">일반</Pill>
    <Pill tone="primary">회사</Pill>
    <Pill tone="pos">곧 도착</Pill>
    <Pill tone="neg">운행 중단</Pill>
    <Pill tone="warn">검증됨</Pill>
    <Pill tone="cool">급행</Pill>
  </div>
);

export const Sizes = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <Pill tone="primary" size="sm">출퇴근</Pill>
    <Pill tone="primary" size="md">출퇴근</Pill>
    <Pill tone="primary" size="lg">출퇴근</Pill>
  </div>
);
