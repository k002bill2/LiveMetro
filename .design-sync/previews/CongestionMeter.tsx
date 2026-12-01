import * as React from 'react';
import { CongestionMeter } from 'livemetro-design';

export const BarWithLabel = () => (
  <div style={{ width: 240, display: 'flex', flexDirection: 'column', gap: 12 }}>{(['low', 'mid', 'high', 'vhigh'] as const).map((l) => <CongestionMeter key={l} level={l} style="bar" showLabel width={120} />)}</div>
);

export const DotsWithLabel = () => (
  <div style={{ width: 240, display: 'flex', flexDirection: 'column', gap: 12 }}>{(['low', 'mid', 'high', 'vhigh'] as const).map((l) => <CongestionMeter key={l} level={l} style="dots" showLabel />)}</div>
);

export const Heat = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{(['low', 'mid', 'high', 'vhigh'] as const).map((l) => <CongestionMeter key={l} level={l} style="heat" showLabel />)}</div>
);
