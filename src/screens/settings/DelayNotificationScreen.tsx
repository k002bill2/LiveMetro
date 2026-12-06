/**
 * Delay Notification Settings Screen
 * Configure delay alerts and thresholds.
 *
 * 디자인 리프레시(아트보드 28 지연 알림) — 플레인 마스터 카드(레드 틴트
 * 아이콘), 알림 기준 세그먼트 컨트롤(3/5/10/15분) + 카드 푸터, 카드 없는
 * 노선 칩 그리드(원형 배지), 출처별 알림 종류 3토글(공식/제보/긴급 — 틴트 아이콘).
 *
 * 시안에 없는 "상세 알림 종류" 5토글·테스트 알림 버튼·인포 박스는
 * 실기능(notificationService의 alertTypes 필터링)이 배선되어 있어
 * 시안 섹션 아래에 보존한다.
 */

import React, { useMemo, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { View, Text, StyleSheet, ScrollView, Switch, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';
import { AlertTriangle, ArrowRightLeft, Building2, Check, Megaphone, Train, Users, XCircle, Zap, type LucideIcon } from 'lucide-react-native';
import { useAuth } from '@/services/auth/AuthContext';

import { useNotifications } from '@/hooks/useNotifications';
import { getSubwayLineColor } from '@/utils/colorUtils';
import type { AlertSourcePreferences } from '@/models/user';
import SettingSection from '@/components/settings/SettingSection';
import SettingToggle from '@/components/settings/SettingToggle';
import { getLineShortLabel } from '@/components/design/LineBadge';

// Includes numbered subway lines + major Seoul metro lines that the Wanted
// design references (신분당/경의중앙/공항철도/수인분당). LINE_LABELS aliases
// for these were registered in PR #34 (commit f906021).
const LINE_IDS: readonly string[] = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '신분당선', '경의중앙선', '공항철도', '수인분당선',
];

const formatLineLabel = (lineId: string): string =>
  /선$|철도$/.test(lineId) ? lineId : `${lineId}호선`;

// 시안 pill의 원형 배지 텍스트 (LM_DATA.LINES[id].label 대응). 숫자 노선은
// 번호 그대로, 광역 노선은 LineBadge.tsx LINE_LABELS와 동일한 축약형.
const LINE_BADGE_LABELS: Record<string, string> = {
  '신분당선': '신분당',
  '경의중앙선': '경의중앙',
  '공항철도': '공항',
  // 디자인 짧은 라벨 「분당」 — LineBadge 라벨 소스 재사용(QA r2 14).
  '수인분당선': getLineShortLabel('수인분당선') ?? '분당',
};

const DEFAULT_ALERT_SOURCES: AlertSourcePreferences = {
  official: true,
  community: true,
  urgent: true,
};

// 시안 thresholdSteps (settings-detail.jsx:399). 레거시 슬라이더(5~30분)로
// 저장된 값은 가장 가까운 스텝으로 스냅해 표시한다.
const THRESHOLD_STEPS: readonly number[] = [3, 5, 10, 15];

const snapToThresholdStep = (value: number): number =>
  THRESHOLD_STEPS.reduce((best, step) =>
    Math.abs(step - value) < Math.abs(best - value) ? step : best,
  );

// wanted-tokens.css --red-500 — WANTED_TOKENS에 red 스케일이 없어 로컬 상수.
// 아이콘 틴트(neg-bg/warn-bg)는 semantic 토큰이 없어 status 토큰에 알파(8자리 hex)를 붙여 만든다
// (라이트/다크 공용, 10%·16%).
// Design tint bgs are identical in light/dark (alpha over the surface).
const NEG_TINT_BG = WANTED_TOKENS.light.negativeBg;
const WARN_TINT_BG = WANTED_TOKENS.light.cautionaryBg;

interface AlertSourceRowSpec {
  readonly key: keyof AlertSourcePreferences;
  readonly Icon: LucideIcon;
  readonly label: string;
  readonly sub: string;
  /** 시안 Row iconBg/iconFg — 미지정 시 기본(회색 틴트/labelNeutral) */
  readonly iconBg?: string;
  readonly iconFg?: string;
}

// 시안 알림 종류 3행 (settings-detail.jsx:502-523)
const ALERT_SOURCE_ROWS: readonly AlertSourceRowSpec[] = [
  {
    key: 'official',
    Icon: Building2,
    label: '공식 운영기관 발표',
    sub: '서울교통공사 · 코레일 공지',
  },
  {
    key: 'community',
    Icon: Megaphone,
    label: '실시간 제보',
    sub: '검증된 사용자 제보 3건 이상',
    iconBg: WARN_TINT_BG,
    iconFg: WANTED_TOKENS.status.amber700,
  },
  {
    key: 'urgent',
    Icon: Zap,
    label: '긴급 푸시',
    sub: '10분 이상 심각한 지연만 진동/소리',
    iconBg: NEG_TINT_BG,
    iconFg: WANTED_TOKENS.status.red500,
  },
];

export const DelayNotificationScreen: React.FC = () => {
  const { user, updateUserPreferences } = useAuth();
  const { sendTestNotification } = useNotifications();
  const semantic = useSemanticTokens();
  const styles = useMemo(() => createStyles(semantic), [semantic]);
  const [saving, setSaving] = useState(false);

  const notificationSettings = user?.preferences.notificationSettings;
  const enabled = notificationSettings?.enabled || false;
  const lineFilter = notificationSettings?.lineFilter ?? [];
  const alertSources = notificationSettings?.alertSources ?? DEFAULT_ALERT_SOURCES;
  const threshold = snapToThresholdStep(
    notificationSettings?.delayThresholdMinutes ?? 5,
  );

  const handleToggleLine = async (lineId: string): Promise<void> => {
    if (!user) return;
    const next = lineFilter.includes(lineId)
      ? lineFilter.filter((id) => id !== lineId)
      : [...lineFilter, lineId];
    try {
      setSaving(true);
      await updateUserPreferences({
        notificationSettings: {
          ...user.preferences.notificationSettings,
          lineFilter: next,
        },
      });
    } catch (error) {
      console.error('Error updating line filter:', error);
      Alert.alert('오류', '설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAlertSource = async (
    key: keyof AlertSourcePreferences,
    value: boolean,
  ): Promise<void> => {
    if (!user) return;
    try {
      setSaving(true);
      await updateUserPreferences({
        notificationSettings: {
          ...user.preferences.notificationSettings,
          alertSources: { ...alertSources, [key]: value },
        },
      });
    } catch (error) {
      console.error(`Error updating alert source ${key}:`, error);
      Alert.alert('오류', '설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (value: boolean): Promise<void> => {
    if (!user) return;

    try {
      setSaving(true);
      await updateUserPreferences({
        notificationSettings: {
          ...user.preferences.notificationSettings,
          enabled: value,
        },
      });
    } catch (error) {
      console.error('Error updating notifications enabled:', error);
      Alert.alert('오류', '설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleThresholdChange = async (value: number): Promise<void> => {
    if (!user) return;

    try {
      await updateUserPreferences({
        notificationSettings: {
          ...user.preferences.notificationSettings,
          delayThresholdMinutes: value,
        },
      });
    } catch (error) {
      console.error('Error updating delay threshold:', error);
      Alert.alert('오류', '설정 저장에 실패했습니다.');
    }
  };

  const handleToggleAlertType = async (
    alertType: 'delays' | 'suspensions' | 'congestion' | 'alternativeRoutes' | 'serviceUpdates',
    value: boolean
  ): Promise<void> => {
    if (!user) return;

    try {
      setSaving(true);
      await updateUserPreferences({
        notificationSettings: {
          ...user.preferences.notificationSettings,
          alertTypes: {
            ...user.preferences.notificationSettings.alertTypes,
            [alertType]: value,
          },
        },
      });
    } catch (error) {
      console.error(`Error updating ${alertType} alert type:`, error);
      Alert.alert('오류', '설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestNotification = async (): Promise<void> => {
    try {
      const success = await sendTestNotification();
      if (success) {
        Alert.alert('성공', '테스트 알림이 전송되었습니다.');
      } else {
        Alert.alert('실패', '알림 권한이 허용되지 않았습니다.');
      }
    } catch (error) {
      console.error('Error sending test notification:', error);
      Alert.alert('오류', '테스트 알림 전송에 실패했습니다.');
    }
  };

  // 시안 28: ON/OFF 모두 플레인 카드 + 레드 틴트 아이콘 (그라디언트 히어로 제거)
  const heroContent = (
    <>
      <View style={styles.heroIconSquare}>
        <AlertTriangle size={22} color={semantic.statusNegative} strokeWidth={2.2} />
      </View>
      <View style={styles.heroTextColumn}>
        <Text style={styles.heroTitle}>지연 알림</Text>
        <Text style={styles.heroSub}>
          {enabled
            ? '내 노선의 지연을 실시간으로 알려드려요'
            : '지연 알림이 꺼져 있어요'}
        </Text>
      </View>
      <Switch
        testID="delay-master-toggle"
        accessibilityLabel="지연 알림"
        value={enabled}
        onValueChange={handleToggleEnabled}
        disabled={saving}
        trackColor={{ false: semantic.lineNormal, true: semantic.primaryNormal }}
        thumbColor={semantic.labelOnColor}
        ios_backgroundColor={semantic.lineNormal}
        style={styles.switchScale}
      />
    </>
  );

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.container}>
      <ScrollView style={styles.content}>
        {/* Master hero (handoff 405-429) */}
        <View style={styles.heroCard}>{heroContent}</View>

        {/* Threshold (handoff 431-467) */}
        <View style={styles.groupLabelRow}>
          <Text style={styles.groupLabelText}>알림 기준</Text>
          <Text style={[styles.groupLabelHint, styles.groupLabelHintAccent]}>
            {threshold}분 이상 지연
          </Text>
        </View>
        <View style={styles.groupCard}>
          <View style={styles.segBlock}>
            <View style={styles.segTrack}>
              {THRESHOLD_STEPS.map((step) => {
                const active = step === threshold;
                return (
                  <TouchableOpacity
                    key={step}
                    testID={`threshold-step-${step}`}
                    onPress={() => handleThresholdChange(step)}
                    accessibilityRole="button"
                    accessibilityLabel={`${step}분 이상 지연 시 알림`}
                    accessibilityState={{ selected: active }}
                    style={[styles.segItem, active && styles.segItemActive]}
                  >
                    <Text style={[styles.segLabel, active && styles.segLabelActive]}>
                      {step}분
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <Text style={styles.cardFooter}>
            설정한 시간보다 짧은 지연은 알림이 오지 않아요.
          </Text>
        </View>

        {/* Lines (handoff 469-499) */}
        <View style={styles.groupLabelRow}>
          <Text style={styles.groupLabelText}>알림 받을 노선</Text>
          <Text style={styles.groupLabelHint}>
            {lineFilter.length === 0
              ? '전체 노선'
              : `${lineFilter.length}개 선택됨`}
          </Text>
        </View>
        <View style={styles.linesWrap}>
          {LINE_IDS.map((lineId) => {
            const selected = lineFilter.includes(lineId);
            const lineColor = getSubwayLineColor(lineId);
            const badgeLabel = LINE_BADGE_LABELS[lineId] ?? lineId;
            return (
              <TouchableOpacity
                key={lineId}
                onPress={() => handleToggleLine(lineId)}
                // Intentionally not gated by `saving` — chips are optimistic
                // multi-select. Each tap derives `next` from the latest
                // lineFilter snapshot; rapid toggles remain responsive.
                // 36pt pill + 4pt hitSlop 상하 = 44pt 터치 타깃.
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="button"
                accessibilityLabel={formatLineLabel(lineId)}
                accessibilityState={{ selected }}
                style={[styles.linePill, selected && styles.linePillSelected]}
              >
                <View
                  style={[
                    styles.lineBadge,
                    badgeLabel.length > 2 && styles.lineBadgeWide,
                    { backgroundColor: lineColor },
                  ]}
                >
                  <Text
                    style={[
                      styles.lineBadgeText,
                      badgeLabel.length > 2 && styles.lineBadgeTextWide,
                    ]}
                  >
                    {badgeLabel}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.linePillText,
                    selected && styles.linePillTextSelected,
                  ]}
                >
                  {formatLineLabel(lineId)}
                </Text>
                {selected ? (
                  // 색만으로 선택 상태를 구분하지 않도록 체크 아이콘 동반 (WCAG 1.4.1)
                  <Check size={12} color={semantic.primaryNormal} strokeWidth={3} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Sources (handoff 501-523) */}
        <View style={styles.groupLabelRow}>
          <Text style={styles.groupLabelText}>알림 종류</Text>
        </View>
        <View style={[styles.groupCard, styles.sourcesCard]}>
          {ALERT_SOURCE_ROWS.map((row, index) => (
            <View
              key={row.key}
              style={[
                styles.sourceRow,
                index === ALERT_SOURCE_ROWS.length - 1 && styles.sourceRowLast,
              ]}
            >
              <View
                style={[
                  styles.sourceIconSquare,
                  { backgroundColor: row.iconBg ?? semantic.bgSubtle },
                ]}
              >
                <row.Icon
                  size={18}
                  color={row.iconFg ?? semantic.labelNeutral}
                  strokeWidth={2}
                />
              </View>
              <View style={styles.sourceTextColumn}>
                <Text style={styles.sourceLabel}>{row.label}</Text>
                <Text style={styles.sourceSub}>{row.sub}</Text>
              </View>
              <Switch
                testID={`source-toggle-${row.key}`}
                accessibilityLabel={row.label}
                value={alertSources[row.key]}
                onValueChange={(value) => handleToggleAlertSource(row.key, value)}
                disabled={saving}
                trackColor={{
                  false: semantic.lineNormal,
                  true: semantic.primaryNormal,
                }}
                thumbColor={semantic.labelOnColor}
                ios_backgroundColor={semantic.lineNormal}
                style={styles.switchScale}
              />
            </View>
          ))}
        </View>

        {/* Detailed Alert Types — preserved legacy 5-toggle for fine-grained control */}
        <SettingSection title="상세 알림 종류" style={styles.legacySectionTop}>
          <Text style={styles.sectionDisclaimer}>
            상세 알림 종류는 위 알림 종류 안에서 다시 한번 필터링됩니다. 알림 종류가 OFF면 해당 출처의 모든 알림이 차단됩니다.
          </Text>
          <SettingToggle
            icon={Train}
            label="열차 지연"
            subtitle="정상 운행 시간보다 지연될 때"
            value={notificationSettings?.alertTypes.delays || false}
            onValueChange={(value) => handleToggleAlertType('delays', value)}
            disabled={saving}
          />
          <SettingToggle
            icon={XCircle}
            label="운행 중단"
            subtitle="열차 운행이 일시 중단될 때"
            value={notificationSettings?.alertTypes.suspensions || false}
            onValueChange={(value) => handleToggleAlertType('suspensions', value)}
            disabled={saving}
          />
          <SettingToggle
            icon={Users}
            label="혼잡도 경고"
            subtitle="열차 혼잡도가 높을 때"
            value={notificationSettings?.alertTypes.congestion || false}
            onValueChange={(value) => handleToggleAlertType('congestion', value)}
            disabled={saving}
          />
          <SettingToggle
            icon={ArrowRightLeft}
            label="대체 경로"
            subtitle="지연 시 대체 경로 추천"
            value={notificationSettings?.alertTypes.alternativeRoutes || false}
            onValueChange={(value) =>
              handleToggleAlertType('alternativeRoutes', value)
            }
            disabled={saving}
          />
          <SettingToggle
            icon={Megaphone}
            label="서비스 업데이트"
            subtitle="노선 변경 및 공지사항"
            value={notificationSettings?.alertTypes.serviceUpdates || false}
            onValueChange={(value) =>
              handleToggleAlertType('serviceUpdates', value)
            }
            disabled={saving}
          />
        </SettingSection>

        {/* Test Notification */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.testButton}
            onPress={handleTestNotification}
          >
            <Text style={styles.testButtonText}>테스트 알림 보내기</Text>
          </TouchableOpacity>
        </View>

        {/* Info Box */}
        <View style={styles.infoBox}>
          <Text style={styles.infoText}>
            ℹ️ 알림은 즐겨찾기에 등록된 역과 자주 이용하는 노선을 기준으로
            전송됩니다.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

DelayNotificationScreen.displayName = 'DelayNotificationScreen';

// Body line height: 13 * 1.6 = 20.8 (relaxed reading rhythm).
const INFO_FONT_SIZE = 13;
const INFO_LINE_HEIGHT = INFO_FONT_SIZE * 1.6;

const createStyles = (semantic: WantedSemanticTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: semantic.bgSubtlePage,
    },
    content: {
      flex: 1,
    },
    // ── Hero (시안 28: plain .card, row padding 18/16, gap 12) ──
    heroCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginTop: WANTED_TOKENS.spacing.s2,
      paddingVertical: 18,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      backgroundColor: semantic.bgBase,
    },
    heroIconSquare: {
      width: 44,
      height: 44,
      borderRadius: WANTED_TOKENS.radius.r6,
      backgroundColor: NEG_TINT_BG,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    heroTextColumn: {
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    heroTitle: {
      fontSize: 17,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    heroSub: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      marginTop: 2,
    },
    switchScale: {
      // Wanted handoff toggles are 44×26 — RN iOS default(51×31)에 0.85 스케일
      transform: [{ scaleX: 0.85 }, { scaleY: 0.85 }],
    },
    // ── Group label / card (시안 .gl: 24/20/8, 13/700 labelAlt) ──
    groupLabelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingTop: WANTED_TOKENS.spacing.s6,
      paddingBottom: WANTED_TOKENS.spacing.s2,
    },
    groupLabelText: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    groupLabelHint: {
      fontSize: 13,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
    },
    groupLabelHintAccent: {
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelAlt,
    },
    groupCard: {
      backgroundColor: semantic.bgBase,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
      overflow: 'hidden',
    },
    sourcesCard: {
      marginBottom: WANTED_TOKENS.spacing.s8,
    },
    // 시안 .ft — 카드 하단 회색 푸터
    cardFooter: {
      paddingVertical: WANTED_TOKENS.spacing.s3,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      backgroundColor: semantic.bgSubtle,
      borderTopWidth: 1,
      borderTopColor: semantic.lineSubtle,
    },
    // ── Threshold segmented control (시안 .seg.in / .sg, 버튼 높이 44) ──
    segBlock: {
      padding: WANTED_TOKENS.spacing.s4,
    },
    segTrack: {
      flexDirection: 'row',
      padding: WANTED_TOKENS.spacing.s1,
      borderRadius: WANTED_TOKENS.radius.r6,
      backgroundColor: semantic.bgSubtle,
    },
    segItem: {
      flex: 1,
      height: 44,
      borderRadius: WANTED_TOKENS.radius.r5,
      justifyContent: 'center',
      alignItems: 'center',
    },
    segItemActive: {
      backgroundColor: semantic.bgBase,
      shadowColor: semantic.labelStrong,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 2,
      elevation: 1,
    },
    segLabel: {
      fontSize: 13,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelAlt,
    },
    segLabelActive: {
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    // ── Line chips (시안 .chips.wrap / .chip, 카드 없이 페이지 위) ──
    linesWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: WANTED_TOKENS.spacing.s2,
      paddingHorizontal: WANTED_TOKENS.spacing.s5,
      paddingBottom: WANTED_TOKENS.spacing.s1,
    },
    linePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 36,
      paddingLeft: WANTED_TOKENS.spacing.s2,
      paddingRight: 14,
      borderRadius: WANTED_TOKENS.radius.pill,
      borderWidth: 1,
      borderColor: semantic.lineNormal,
      backgroundColor: semantic.bgBase,
    },
    linePillSelected: {
      borderColor: semantic.primaryNormal,
      backgroundColor: semantic.primaryBg,
    },
    lineBadge: {
      minWidth: 20,
      height: 20,
      borderRadius: WANTED_TOKENS.radius.pill,
      justifyContent: 'center',
      alignItems: 'center',
    },
    lineBadgeWide: {
      paddingHorizontal: 6,
    },
    lineBadgeText: {
      fontSize: 13,
      fontFamily: weightToFontFamily('800'),
      color: semantic.labelOnColor,
    },
    lineBadgeTextWide: {
      fontSize: 13,
    },
    linePillText: {
      fontSize: 13,
      fontFamily: weightToFontFamily('600'),
      color: semantic.labelNormal,
    },
    linePillTextSelected: {
      fontFamily: weightToFontFamily('700'),
      color: semantic.primaryNormal,
    },
    // ── Alert source rows (handoff Row: 32px icon square + 14/600 label) ──
    sourceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: semantic.lineSubtle,
    },
    sourceRowLast: {
      borderBottomWidth: 0,
    },
    sourceIconSquare: {
      width: 36,
      height: 36,
      borderRadius: WANTED_TOKENS.radius.r5,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    sourceTextColumn: {
      flex: 1,
      marginRight: WANTED_TOKENS.spacing.s3,
    },
    sourceLabel: {
      fontSize: 15,
      lineHeight: 22,
      fontFamily: weightToFontFamily('700'),
      color: semantic.labelStrong,
    },
    sourceSub: {
      fontSize: 13,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      lineHeight: 18,
      marginTop: 2,
    },
    // ── Legacy sections (unchanged) ──
    legacySectionTop: {
      marginTop: 0,
    },
    section: {
      marginBottom: WANTED_TOKENS.spacing.s5,
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
    },
    testButton: {
      backgroundColor: WANTED_TOKENS.blue[500],
      paddingVertical: WANTED_TOKENS.spacing.s4,
      borderRadius: WANTED_TOKENS.radius.r8,
      alignItems: 'center',
    },
    testButtonText: {
      fontSize: 14,
      fontFamily: weightToFontFamily('700'),
      color: '#FFFFFF',
    },
    infoBox: {
      // Translucent blue tint adapts to both light and dark themes
      // (Phase 45.1 — same pattern as MarkdownViewer.blockquote).
      backgroundColor: 'rgba(0,102,255,0.10)',
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingVertical: WANTED_TOKENS.spacing.s4,
      marginHorizontal: WANTED_TOKENS.spacing.s5,
      marginBottom: WANTED_TOKENS.spacing.s5,
      borderRadius: WANTED_TOKENS.radius.r8,
      borderWidth: 1,
      borderColor: semantic.lineSubtle,
    },
    infoText: {
      fontSize: INFO_FONT_SIZE,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelNeutral,
      lineHeight: INFO_LINE_HEIGHT,
    },
    sectionDisclaimer: {
      paddingHorizontal: WANTED_TOKENS.spacing.s4,
      paddingTop: WANTED_TOKENS.spacing.s3,
      paddingBottom: WANTED_TOKENS.spacing.s2,
      fontSize: 13,
      fontFamily: weightToFontFamily('500'),
      color: semantic.labelAlt,
      lineHeight: 18,
    },
  });

export default DelayNotificationScreen;
