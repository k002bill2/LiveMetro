import * as React from 'react';
import { CongestionBar } from 'livemetro-design';

export const Levels = () => (
  <div style={{ width: 200, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <CongestionBar level="low" width={160} height={8} />
    <CongestionBar level="mid" width={160} height={8} />
    <CongestionBar level="high" width={160} height={8} />
    <CongestionBar level="vhigh" width={160} height={8} />
  </div>
);

export const DefaultSize = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <CongestionBar level="low" />
    <CongestionBar level="mid" />
    <CongestionBar level="high" />
    <CongestionBar level="vhigh" />
  </div>
);
