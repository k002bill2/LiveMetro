/**
 * BrandLogos — 소셜 로그인 브랜드 마크 (장식용 SVG).
 *
 * 브랜드 가이드 색은 테마 토큰 예외다 (다크/라이트와 무관하게 고정).
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

interface BrandLogoProps {
  size?: number;
}

/** Google 브랜드 가이드 색 */
const GOOGLE_BRAND_COLORS = {
  blue: '#4285F4',
  green: '#34A853',
  yellow: '#FBBC05',
  red: '#EA4335',
} as const;

/** Kakao 심볼 색 (버튼 fg 와 동일한 브랜드 색) */
const KAKAO_SYMBOL_COLOR = '#191919';

export const GoogleLogo: React.FC<BrandLogoProps> = ({ size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 48 48">
    <Path
      fill={GOOGLE_BRAND_COLORS.red}
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <Path
      fill={GOOGLE_BRAND_COLORS.blue}
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <Path
      fill={GOOGLE_BRAND_COLORS.yellow}
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <Path
      fill={GOOGLE_BRAND_COLORS.green}
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </Svg>
);

export const KakaoLogo: React.FC<BrandLogoProps> = ({ size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      fill={KAKAO_SYMBOL_COLOR}
      d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77l-.95 3.48c-.08.3.26.54.52.37l4.15-2.74c.52.06 1.05.1 1.62.1 5.52 0 10-3.58 10-8s-4.48-8-10-8z"
    />
  </Svg>
);
