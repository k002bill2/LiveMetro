import * as React from 'react';
import { LineBadge } from 'livemetro-design';

export const NumberedLines = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((l) => <LineBadge key={l} line={l} />)}</div>
);

export const NamedLines = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{['sinbundang', 'bundang', 'gyeongui', 'airport', 'gyeongchun', 'gimpo', 'wooyisinseol', 'gtx_a'].map((l) => <LineBadge key={l} line={l} />)}</div>
);

export const Sizes = () => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{[18, 24, 32, 40].map((s) => <LineBadge key={s} line="2" size={s} />)}{[18, 24, 32, 40].map((s) => <LineBadge key={'n' + s} line="sinbundang" size={s} />)}</div>
);
