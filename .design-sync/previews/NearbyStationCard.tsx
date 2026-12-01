import * as React from 'react';
import { NearbyStationCard } from 'livemetro-design';

export const WithNextArrival = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <NearbyStationCard lineIds={['2', 'sinbundang']} stationName="강남" distanceM={180} walkMin={3} exitNumber="9" nextArrival={{ lineId: '2', destination: '잠실', minutes: 2 }} congestion="mid" trailingArrivalLabel="+1대 더" onPress={() => {}} />
  </div>
);

export const StationInfoOnly = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <NearbyStationCard lineIds={['3']} stationName="신사" distanceM={420} onPress={() => {}} />
  </div>
);

export const HorizontalList = () => (
  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
    <NearbyStationCard lineIds={['2', 'sinbundang']} stationName="강남" distanceM={180} exitNumber="9" nextArrival={{ lineId: '2', destination: '잠실', minutes: 2 }} congestion="mid" />
    <NearbyStationCard lineIds={['2']} stationName="역삼" distanceM={650} exitNumber="3" nextArrival={{ lineId: '2', destination: '신도림', minutes: 5 }} congestion="vhigh" />
    <NearbyStationCard lineIds={['9']} stationName="신논현" distanceM={720} nextArrival={{ lineId: '9', destination: '김포공항', minutes: 7 }} congestion="low" />
  </div>
);
