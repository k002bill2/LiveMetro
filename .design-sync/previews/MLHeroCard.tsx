import * as React from 'react';
import { MLHeroCard } from 'livemetro-design';

export const FasterThanUsual = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <MLHeroCard origin="홍대입구" destination="강남" predictedMinutes={28} deltaMinutes={-3} departureTime="08:32" arrivalTime="09:00" confidence={0.87} onPress={() => {}} />
  </div>
);

export const SlowerThanUsual = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <MLHeroCard origin="홍대입구" destination="강남" predictedMinutes={36} deltaMinutes={5} departureTime="08:32" arrivalTime="09:08" confidence={0.72} onPress={() => {}} />
  </div>
);

export const PredictionOnly = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <MLHeroCard origin="잠실" destination="시청" predictedMinutes={31} />
  </div>
);
