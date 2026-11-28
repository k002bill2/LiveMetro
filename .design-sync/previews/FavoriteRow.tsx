import * as React from 'react';
import { FavoriteRow } from 'livemetro-design';

export const WithNickname = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><FavoriteRow lines={['2']} stationName="강남" nickname="회사" destinationLabel="잠실 방면" congestion="mid" nextMinutes={3} onPress={() => {}} /></div>
);

export const ImminentTransferStation = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><FavoriteRow lines={['2', 'sinbundang']} stationName="강남" destinationLabel="신사 방면" congestion="high" nextMinutes={1} imminent onPress={() => {}} /></div>
);

export const CommuteWithDragHandle = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><FavoriteRow lines={['2']} stationName="홍대입구" isCommute destinationLabel="신도림 방면" congestion="low" nextMinutes={6} showDragHandle onPress={() => {}} /></div>
);

export const NoArrivalInfo = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><FavoriteRow lines={['9']} stationName="여의도" destinationLabel="중앙보훈병원 방면" nextMinutes={null as unknown as number} onPress={() => {}} /></div>
);

export const ConnectionLost = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><FavoriteRow lines={['5']} stationName="광화문" nickname="집" destinationLabel="방화 방면" nextMinutes={null as unknown as number} connectionLost onPress={() => {}} /></div>
);
