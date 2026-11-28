import * as React from 'react';
import { Radio } from 'livemetro-design';

export const States = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <Radio selected />
    <Radio selected={false} />
    <Radio selected disabled />
    <Radio selected={false} disabled />
  </div>
);

export const Sizes = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <Radio selected size="sm" />
    <Radio selected size="md" />
    <Radio selected={false} size="sm" />
    <Radio selected={false} size="md" />
  </div>
);

export const InOptionRows = () => (
  <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 12 }}>
    {[['최소 환승', true], ['최단 시간', false], ['엘리베이터 우선', false]].map(([label, on]) => (
      <div key={String(label)} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Radio selected={Boolean(on)} />
        <span style={{ fontFamily: 'Pretendard-SemiBold', fontSize: 16, lineHeight: '22px', color: 'var(--label-normal)' }}>{label}</span>
      </div>
    ))}
  </div>
);
