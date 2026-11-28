import * as React from 'react';
import { CommuteRouteCard } from 'livemetro-design';

export const MorningCommute = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommuteRouteCard origin="홍대입구" destination="강남" departureTime="08:32" arrivalTime="09:00" lineId="2" walkMinutes={4} rideMinutes={18} directionLabel="잠실 방면" stationCount={8} transferCount={0} fareKrw={1450} onPressEdit={() => {}} onStartGuidance={() => {}} /></div>
);

export const WithoutGuidanceAction = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommuteRouteCard origin="홍대입구" destination="강남" departureTime="08:32" arrivalTime="09:00" lineId="2" walkMinutes={4} rideMinutes={18} directionLabel="잠실 방면" stationCount={8} transferCount={0} fareKrw={1450} onPressEdit={() => {}} /></div>
);

export const EveningCommute = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <CommuteRouteCard title="오늘의 퇴근 경로" origin="강남" destination="홍대입구" departureTime="18:40" arrivalTime="19:12" lineId="2" walkMinutes={6} rideMinutes={20} directionLabel="신도림 방면" stationCount={8} transferCount={0} fareKrw={1450} onPressEdit={() => {}} onStartGuidance={() => {}} />
  </div>
);

export const TimelineOnly = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><CommuteRouteCard origin="사당" destination="서울역" departureTime="07:50" arrivalTime="08:12" lineId="4" rideMinutes={17} directionLabel="당고개 방면" /></div>
);
