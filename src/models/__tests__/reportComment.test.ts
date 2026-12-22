import {
  anonymizeDisplayName,
  CommentSortLabels,
  getDisplayNameInitial,
  resolveDisplayName,
} from '../reportComment';

describe('reportComment model helpers', () => {
  describe('anonymizeDisplayName', () => {
    it('returns first char + ** for normal name', () => {
      expect(anonymizeDisplayName('김철수')).toBe('김**');
      expect(anonymizeDisplayName('이영희')).toBe('이**');
    });

    it('handles single-char name', () => {
      expect(anonymizeDisplayName('Z')).toBe('Z**');
    });

    it.each(['', '   ', '\t\n', null, undefined, '익명', '익명 사용자'])(
      'returns 익명 when there is no real name (%j)',
      name => {
        expect(anonymizeDisplayName(name)).toBe('익명');
      },
    );

    it('ignores leading whitespace', () => {
      expect(anonymizeDisplayName('  김철수 ')).toBe('김**');
    });

    it('keeps a leading emoji intact instead of splitting its surrogate pair', () => {
      expect(anonymizeDisplayName('😀철수')).toBe('😀**');
    });

    it('leaves an already masked name unchanged', () => {
      expect(anonymizeDisplayName('김**')).toBe('김**');
      expect(anonymizeDisplayName('😀**')).toBe('😀**');
    });
  });

  describe('resolveDisplayName', () => {
    it('returns the trimmed profile name', () => {
      expect(resolveDisplayName(' 김철수 ')).toBe('김철수');
    });

    it.each(['', '   ', null, undefined, '익명 사용자'])(
      'returns 익명 when there is no real name (%j)',
      name => {
        expect(resolveDisplayName(name)).toBe('익명');
      },
    );
  });

  describe('getDisplayNameInitial', () => {
    it('returns the first whole character', () => {
      expect(getDisplayNameInitial('김**')).toBe('김');
      expect(getDisplayNameInitial('😀**')).toBe('😀');
    });

    it('returns 익 when there is no name', () => {
      expect(getDisplayNameInitial(undefined)).toBe('익');
      expect(getDisplayNameInitial('  ')).toBe('익');
    });
  });

  describe('CommentSortLabels', () => {
    it('exposes Korean labels for both modes', () => {
      expect(CommentSortLabels.newest).toBe('최신순');
      expect(CommentSortLabels.popular).toBe('인기순');
    });
  });
});
