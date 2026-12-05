/**
 * HeaderBackButton — 네이티브 스택 헤더 좌측 아이콘 전용 뒤로 버튼(전 화면 공유).
 * 네이티브 back 대신 커스텀 headerLeft로 써서 iOS 26 glass 캡슐을
 * headerLeftBackgroundVisible:false로 끌 수 있게 한다(네이티브 back에는 미적용).
 * 자체적으로 테마를 구독한다 — HeaderSaveLabel 패턴.
 */
import React from 'react';
import { TouchableOpacity } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useSemanticTokens } from '@/services/theme';

interface HeaderBackButtonProps {
  readonly onPress: () => void;
}

// 24pt 아이콘 + 상하좌우 hitSlop 10 → 44pt 터치 영역.
const ICON_SIZE = 24;
const HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 } as const;

export const HeaderBackButton: React.FC<HeaderBackButtonProps> = ({ onPress }) => {
  const semantic = useSemanticTokens();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="뒤로"
      hitSlop={HIT_SLOP}
    >
      <ChevronLeft size={ICON_SIZE} strokeWidth={2} color={semantic.labelNeutral} />
    </TouchableOpacity>
  );
};

export default HeaderBackButton;
