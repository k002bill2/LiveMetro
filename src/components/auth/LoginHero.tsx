/**
 * LoginHero — abstract subway-line illustration + wordmark (Wanted Design System).
 *
 * Design refresh (2026-11-29, artboard 06): flat page-tone backdrop, five gently
 * curving line paths, four open station nodes, and a wordmark with brand badge.
 */
import React, { memo } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Text, View, StyleSheet } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { TrainFront } from 'lucide-react-native';
import { WANTED_TOKENS, typeStyle } from '@/styles/modernTheme';

interface LoginHeroProps {
  testID?: string;
}

// Seoul line brand colors (fixed identity colors, theme-independent).
const LINE_PATHS: readonly { color: string; d: string }[] = [
  { color: '#00A84D', d: 'M-20 64 Q130 52 260 59.2 T420 66.4' }, // 2호선
  { color: '#0052A4', d: 'M-20 96 Q130 96 260 96 T420 96' }, // 1호선
  { color: '#EF7C1C', d: 'M-20 128 Q130 142 260 133.6 T420 125.2' }, // 3호선
  { color: '#996CAC', d: 'M-20 160 Q130 154 260 157.6 T420 161.2' }, // 5호선
  { color: '#D4003B', d: 'M-20 192 Q130 200 260 195.2 T420 190.4' }, // 신분당
];

const STATIONS: readonly { cx: number; cy: number; color: string }[] = [
  { cx: 70, cy: 57, color: '#00A84D' },
  { cx: 222, cy: 96, color: '#0052A4' },
  { cx: 94, cy: 136, color: '#EF7C1C' },
  { cx: 234, cy: 158, color: '#996CAC' },
];

const HERO_HEIGHT = 260;

const LoginHeroImpl: React.FC<LoginHeroProps> = ({ testID }) => {
  const semantic = useSemanticTokens();

  return (
    <View testID={testID} style={[styles.hero, { backgroundColor: semantic.bgSubtlePage }]}>
      <Svg
        viewBox={`0 0 390 ${HERO_HEIGHT}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        {LINE_PATHS.map((l) => (
          <Path
            key={l.d}
            d={l.d}
            stroke={l.color}
            strokeWidth={6}
            fill="none"
            strokeLinecap="round"
          />
        ))}
        {STATIONS.map((s) => (
          <Circle
            key={`${s.cx}-${s.cy}`}
            cx={s.cx}
            cy={s.cy}
            r={5}
            fill={semantic.bgBase}
            stroke={s.color}
            strokeWidth={3}
          />
        ))}
      </Svg>
      <View style={styles.wordmarkContainer}>
        <View style={[styles.brandBadge, { backgroundColor: semantic.primaryNormal }]}>
          <TrainFront size={24} color="#FFFFFF" strokeWidth={2} />
        </View>
        <View>
          <Text style={[styles.wordmarkText, { color: semantic.labelStrong }]}>LiveMetro</Text>
          <Text style={[styles.taglineText, { color: semantic.labelAlt }]}>
            실시간 · ML 예측 · 커뮤니티
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  hero: {
    position: 'relative',
    height: HERO_HEIGHT,
    width: '100%',
    overflow: 'hidden',
  },
  wordmarkContainer: {
    position: 'absolute',
    left: WANTED_TOKENS.spacing.s5,
    bottom: WANTED_TOKENS.spacing.s5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
  },
  brandBadge: {
    width: 48,
    height: 48,
    borderRadius: WANTED_TOKENS.radius.r6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmarkText: {
    ...typeStyle('title3', '800'),
  },
  taglineText: {
    ...typeStyle('caption2'),
  },
});

export const LoginHero = memo(LoginHeroImpl);
LoginHero.displayName = 'LoginHero';
