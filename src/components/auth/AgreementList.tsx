/**
 * AgreementList — "전체 동의" plus one row per agreement, shared by the screens
 * that collect the required agreements after a sign-in.
 */
import React, { useCallback, useState } from 'react';
import { useSemanticTokens } from '@/services/theme';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, ChevronRight } from 'lucide-react-native';

import { WANTED_TOKENS, weightToFontFamily, MIN_FONT_SIZE } from '@/styles/modernTheme';

type AgreementId = 'terms' | 'privacy' | 'age' | 'marketing';
export type LegalDocument = 'TermsOfService' | 'PrivacyPolicy';

interface AgreementRow {
  id: AgreementId;
  label: string;
  required: boolean;
  /** Legal document opened by the row's detail button. */
  document?: LegalDocument;
}

export const AGREEMENT_ROWS: readonly AgreementRow[] = [
  { id: 'terms', label: '이용약관', required: true, document: 'TermsOfService' },
  { id: 'privacy', label: '개인정보 처리방침', required: true, document: 'PrivacyPolicy' },
  { id: 'age', label: '만 14세 이상입니다', required: true },
  { id: 'marketing', label: '마케팅 정보 수신', required: false },
];

export const REQUIRED_AGREEMENT_ROWS: readonly AgreementRow[] = AGREEMENT_ROWS.filter((row) => row.required);

type AgreementValues = Readonly<Record<AgreementId, boolean>>;

const NONE_AGREED: AgreementValues = { terms: false, privacy: false, age: false, marketing: false };

interface AgreementState {
  values: AgreementValues;
  allAgreed: boolean;
  requiredAgreed: boolean;
  toggleAll: () => void;
  toggleOne: (id: AgreementId) => void;
}

/** Choices for `rows`, which must be a constant. */
export const useAgreements = (rows: readonly AgreementRow[]): AgreementState => {
  const [values, setValues] = useState<AgreementValues>(NONE_AGREED);

  const toggleAll = useCallback(() => {
    setValues((prev) => {
      const next = !rows.every((row) => prev[row.id]);
      return rows.reduce<AgreementValues>((acc, row) => ({ ...acc, [row.id]: next }), prev);
    });
  }, [rows]);

  const toggleOne = useCallback((id: AgreementId) => {
    setValues((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  return {
    values,
    allAgreed: rows.every((row) => values[row.id]),
    requiredAgreed: rows.every((row) => !row.required || values[row.id]),
    toggleAll,
    toggleOne,
  };
};

interface AgreementListProps {
  rows: readonly AgreementRow[];
  agreements: AgreementState;
  /** Also show the detail arrow on rows without a document. */
  showEmptyDetails?: boolean;
  onOpenDocument: (document: LegalDocument) => void;
}

export const AgreementList: React.FC<AgreementListProps> = ({
  rows,
  agreements: { values, allAgreed, toggleAll, toggleOne },
  showEmptyDetails = false,
  onOpenDocument,
}) => {
  const semantic = useSemanticTokens();

  return (
    <View
      style={[
        styles.agreementBox,
        { backgroundColor: semantic.bgBase, borderColor: semantic.lineSubtle },
      ]}
      testID="agreements-box"
    >
      <Pressable
        onPress={toggleAll}
        accessibilityRole="checkbox"
        accessibilityLabel="전체 동의"
        accessibilityState={{ checked: allAgreed }}
        style={[styles.agreementHeaderRow, { backgroundColor: semantic.bgSubtle }]}
        testID="agreement-all"
      >
        <CheckBox
          checked={allAgreed}
          primary={semantic.primaryNormal}
          subtle={semantic.lineNormal}
          base={semantic.bgBase}
          mark={semantic.labelOnColor}
        />
        <Text
          style={[
            styles.agreementHeaderLabel,
            { color: semantic.labelStrong, fontFamily: weightToFontFamily('700') },
          ]}
        >
          전체 동의
        </Text>
      </Pressable>
      {rows.map((row) => {
        const checked = values[row.id];
        return (
          <View key={row.id} style={styles.agreementRow}>
            <Pressable
              onPress={() => toggleOne(row.id)}
              accessibilityRole="checkbox"
              accessibilityLabel={`${row.required ? '필수' : '선택'} ${row.label}`}
              accessibilityState={{ checked }}
              style={styles.agreementCheckArea}
              testID={`agreement-${row.id}`}
            >
              <CheckBox
                checked={checked}
                primary={semantic.primaryNormal}
                subtle={semantic.lineNormal}
                base={semantic.bgBase}
                mark={semantic.labelOnColor}
              />
              <Text
                style={[
                  styles.agreementLabel,
                  {
                    color: semantic.labelNeutral,
                    fontFamily: weightToFontFamily('500'),
                  },
                ]}
              >
                <Text
                  style={{
                    color: row.required ? semantic.primaryNormal : semantic.labelAlt,
                    fontFamily: weightToFontFamily('700'),
                  }}
                >
                  ({row.required ? '필수' : '선택'}){' '}
                </Text>
                {row.label}
              </Text>
            </Pressable>
            {row.document || showEmptyDetails ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`${row.label} 자세히 보기`}
                hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                onPress={() => { if (row.document) onOpenDocument(row.document); }}
                style={styles.agreementDetail}
                testID={`agreement-${row.id}-detail`}
              >
                <ChevronRight size={16} color={semantic.labelAlt} strokeWidth={2} />
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

interface CheckBoxProps {
  checked: boolean;
  primary: string;
  subtle: string;
  base: string;
  mark: string;
}

const CheckBox: React.FC<CheckBoxProps> = ({ checked, primary, subtle, base, mark }) => (
  <View
    style={[
      checkBoxStyles.box,
      {
        backgroundColor: checked ? primary : base,
        borderColor: checked ? primary : subtle,
      },
    ]}
  >
    {checked ? <Check size={14} color={mark} strokeWidth={3} /> : null}
  </View>
);

const checkBoxStyles = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    borderRadius: WANTED_TOKENS.radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const styles = StyleSheet.create({
  agreementBox: {
    marginTop: WANTED_TOKENS.spacing.s6,
    borderRadius: WANTED_TOKENS.radius.r8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  agreementHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: WANTED_TOKENS.spacing.s3,
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: WANTED_TOKENS.spacing.s4,
  },
  agreementHeaderLabel: {
    fontSize: MIN_FONT_SIZE,
    lineHeight: 22,
    fontFamily: weightToFontFamily('700'),
  },
  agreementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingVertical: 2,
    paddingLeft: WANTED_TOKENS.spacing.s4,
    paddingRight: WANTED_TOKENS.spacing.s1,
  },
  agreementCheckArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: WANTED_TOKENS.spacing.s3,
  },
  agreementLabel: {
    flexShrink: 1,
    fontSize: MIN_FONT_SIZE,
    lineHeight: 20,
    fontFamily: weightToFontFamily('500'),
  },
  agreementDetail: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
