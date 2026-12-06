/**
 * Font floor helpers — 화면에 그려지는 글자가 MIN_FONT_SIZE(15) 아래로 내려가지 않게 한다.
 *
 * adjustsFontSizeToFit 는 플랫폼별로 하한 보장이 다르다.
 * - iOS: minimumFontScale 을 존중하므로 base × scale ≥ MIN_FONT_SIZE 가 되도록 scale 을 올림 계산한다.
 * - Android(RN 0.83 Fabric): minimumFontScale 을 무시하고 4dp 까지 줄일 수 있어 자동 축소를 끈다.
 * - base ≤ MIN_FONT_SIZE: 줄일 여지가 없으므로 끈다(말줄임으로 처리).
 */
import { Platform } from 'react-native';
import { MIN_FONT_SIZE } from '@/styles/modernTheme';

export interface AutoShrinkProps {
  adjustsFontSizeToFit?: true;
  minimumFontScale?: number;
}

/** 0.01 단위 올림. 부동소수 오차(예: 13/20*100 = 65.00000000000001)로 한 단계 더 올라가지 않게 보정. */
const ceil2 = (value: number): number => Math.ceil(value * 100 - 1e-9) / 100;

export const autoShrinkProps = (baseFontSize: number): AutoShrinkProps => {
  if (Platform.OS !== 'ios' || baseFontSize <= MIN_FONT_SIZE) {
    return {};
  }
  return {
    adjustsFontSizeToFit: true,
    minimumFontScale: ceil2(MIN_FONT_SIZE / baseFontSize),
  };
};
