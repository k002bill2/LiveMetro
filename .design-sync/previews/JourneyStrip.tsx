import * as React from 'react';
import { JourneyStrip } from 'livemetro-design';

export const DirectRide = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><JourneyStrip legs={[{ type: 'train', lineId: '2', minutes: 18 }]} /></div>
);

export const OneTransfer = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <JourneyStrip legs={[{ type: 'train', lineId: '2', minutes: 14 }, { type: 'transfer' }, { type: 'train', lineId: 'sinbundang', minutes: 9, label: '신분당' }]} />
  </div>
);

export const WalkAndTwoTransfers = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <JourneyStrip
      legs={[
        { type: 'walk', minutes: 5 },
        { type: 'train', lineId: '6', minutes: 8 },
        { type: 'transfer' },
        { type: 'train', lineId: '2', minutes: 16 },
        { type: 'transfer' },
        { type: 'train', lineId: '9', minutes: 11 },
      ]}
    />
  </div>
);
