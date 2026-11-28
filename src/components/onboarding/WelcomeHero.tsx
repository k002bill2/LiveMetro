/**
 * WelcomeHero — abstract line graphic + center pin used on the onboarding
 * step 1/4 entry screen.
 *
 * Design refresh (2026-11): four full-bleed subway-line strokes (2·1·3·5호선
 * colors) run edge to edge in gentle quadratic curves, anchored by a 64pt
 * primary pin ringed with the page background so the lines appear to pass
 * behind it. Path coordinates come from the 390×200 artboard and are scaled
 * horizontally to the device width.
 */
import React, { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { TrainFront } from 'lucide-react-native';

import { getSubwayLineColor } from '@/utils/colorUtils';

interface WelcomeHeroProps {
  testID?: string;
  primaryColor: string;
  pinIconColor: string;
  /** Page background — drawn as an 8pt ring around the pin. */
  ringColor?: string;
  isDark?: boolean;
}

const HERO_HEIGHT = 200;
const ARTBOARD_WIDTH = 390;
const PIN_SIZE = 64;
const PIN_RING = 8;
const STROKE_WIDTH = 6;

export const WelcomeHero: React.FC<WelcomeHeroProps> = ({
  testID = 'welcome-hero',
  primaryColor,
  pinIconColor,
  ringColor,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const w = Math.max(320, screenWidth);
  const h = HERO_HEIGHT;

  // Four line strokes per the artboard (top→bottom: 2·1·3·5호선). Each is
  // `M start Q control T end` in artboard units, x scaled to the device.
  const paths = useMemo(() => {
    const x = (v: number): number => (v * w) / ARTBOARD_WIDTH;
    return [
      { d: `M ${x(-20)} 60 Q ${x(130)} 50 ${x(260)} 56 T ${x(420)} 62`, stroke: getSubwayLineColor('2') },
      { d: `M ${x(-20)} 90 Q ${x(130)} 90 ${x(260)} 90 T ${x(420)} 90`, stroke: getSubwayLineColor('1') },
      { d: `M ${x(-20)} 120 Q ${x(130)} 132 ${x(260)} 124.8 T ${x(420)} 117.6`, stroke: getSubwayLineColor('3') },
      { d: `M ${x(-20)} 150 Q ${x(130)} 144 ${x(260)} 147.6 T ${x(420)} 151.2`, stroke: getSubwayLineColor('5') },
    ];
  }, [w]);

  return (
    <View style={[styles.wrap, { height: HERO_HEIGHT }]} testID={testID}>
      <Svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        pointerEvents="none"
        style={styles.svg}
      >
        {paths.map((p, i) => (
          <Path
            key={i}
            d={p.d}
            stroke={p.stroke}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            fill="none"
          />
        ))}
      </Svg>
      <View
        style={[
          styles.pin,
          {
            backgroundColor: primaryColor,
            borderColor: ringColor ?? 'transparent',
          },
        ]}
        testID={`${testID}-pin`}
      >
        <TrainFront size={28} color={pinIconColor} strokeWidth={2.2} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  svg: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  pin: {
    // Ring is drawn as a border so the visible disc stays PIN_SIZE.
    width: PIN_SIZE + PIN_RING * 2,
    height: PIN_SIZE + PIN_RING * 2,
    borderRadius: (PIN_SIZE + PIN_RING * 2) / 2,
    borderWidth: PIN_RING,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default WelcomeHero;
