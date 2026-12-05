/**
 * Both native-stack navigators must take their screenOptions from the shared
 * builder (glass-free back/right items). Rendering the navigators would load
 * every screen, so this checks the wiring in source instead.
 */
import fs from 'fs';
import path from 'path';

const read = (file: string): string =>
  fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

describe('native-stack navigators use buildStackScreenOptions', () => {
  it.each(['RootNavigator.tsx', 'SettingsNavigator.tsx'])('%s', (file) => {
    const source = read(file);
    expect(source).toMatch(/screenOptions=\{\(\w*\) => \(\{\s*\.\.\.buildStackScreenOptions\(semantic\)\(/);
    expect(source).not.toMatch(/headerLeftBackgroundVisible|headerRightBackgroundVisible/);
  });
});
