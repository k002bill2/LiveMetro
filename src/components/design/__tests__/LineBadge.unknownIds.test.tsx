import React from 'react';
import { render } from '@testing-library/react-native';
import { LineBadge, getLineShortLabel, hasLineBadge } from '../LineBadge';

describe.each(['constructor', '__proto__', 'toString', 'zzz'])('LineBadge with unregistered id %s', id => {
  it('has no label', () => {
    expect(getLineShortLabel(id)).toBeNull();
  });

  it('has no badge', () => {
    expect(hasLineBadge(id)).toBe(false);
  });

  it('renders nothing', () => {
    expect(render(<LineBadge line={id} />).toJSON()).toBeNull();
  });
});
