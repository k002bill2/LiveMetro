import * as React from 'react';
import { CongestionDots } from 'livemetro-design';

export const Levels = () => (
  <div style={{ width: 200, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <CongestionDots level="low" dotSize={10} gap={4} />
    <CongestionDots level="mid" dotSize={10} gap={4} />
    <CongestionDots level="high" dotSize={10} gap={4} />
    <CongestionDots level="vhigh" dotSize={10} gap={4} />
  </div>
);

export const DefaultSize = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <CongestionDots level="low" />
    <CongestionDots level="mid" />
    <CongestionDots level="high" />
    <CongestionDots level="vhigh" />
  </div>
);
