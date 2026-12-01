import * as React from 'react';
import { HomeTopBar } from 'livemetro-design';

export const WithUnreadAlert = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><HomeTopBar userName="지수" dateTime="2026.05.03 (일) · 오전 8:32" hasUnread onBellPress={() => {}} /></div>
);

export const NoUnread = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><HomeTopBar userName="지수" dateTime="2026.05.03 (일) · 오후 6:10" onBellPress={() => {}} /></div>
);

export const CustomGreeting = () => (
  <div style={{ width: 360, display: 'flex', flexDirection: 'column', gap: 12 }}><HomeTopBar userName="민준" greeting="좋은 아침이에요" dateTime="2026.05.03 (일) · 오전 7:05" hasUnread={false} /></div>
);
