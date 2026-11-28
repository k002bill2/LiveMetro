import * as React from 'react';
import { QuickActionsGrid, icons } from 'livemetro-design';

export const HomeActions = () => (
  <div style={{ width: 400, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <QuickActionsGrid
      actions={[
        { id: 'route', Icon: icons.Search, label: '경로검색', onPress: () => {} },
        { id: 'map', Icon: icons.Map, label: '노선도', onPress: () => {} },
        { id: 'mylocation', Icon: icons.MapPin, label: '내 위치', onPress: () => {} },
        { id: 'report', Icon: icons.Megaphone, label: '제보', onPress: () => {} },
        { id: 'cert', Icon: icons.FileText, label: '증명서', onPress: () => {} },
      ]}
    />
  </div>
);

export const FourActions = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}>
    <QuickActionsGrid
      actions={[
        { id: 'route', Icon: icons.Search, label: '경로검색', onPress: () => {} },
        { id: 'map', Icon: icons.Map, label: '노선도', onPress: () => {} },
        { id: 'favorites', Icon: icons.Star, label: '즐겨찾기', onPress: () => {} },
        { id: 'alerts', Icon: icons.Bell, label: '알림', onPress: () => {} },
      ]}
    />
  </div>
);
