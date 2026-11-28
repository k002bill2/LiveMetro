// design-sync web entry — what window.LiveMetro exposes to Claude Design.
// Composition only: re-exports the app's real design atoms plus the theme
// provider/hooks they read from. Built by .design-sync/build-web.mjs.
import './web-setup';

export * from '@/components/design';
export { ThemeProvider, useTheme, useSemanticTokens } from '@/services/theme';
export { WANTED_TOKENS, typeStyle, weightToFontFamily } from '@/styles/modernTheme';
export { SUBWAY_LINE_COLORS } from '@/utils/colorUtils';
// Lucide icon set the app uses everywhere (QuickActionsGrid takes one per action).
// Lowercase on purpose: a PascalCase namespace would be read as a compound component.
export * as icons from 'lucide-react-native';
