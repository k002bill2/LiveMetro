const withFirebaseConfigureGuard = require('../withFirebaseConfigureGuard');
const { assertFirebaseConfigureOrder } = withFirebaseConfigureGuard;
const { IOSConfig } = require('@expo/config-plugins');

const configure = 'FirebaseApp.configure()';
const factory = 'RNFBAppCheckModule.sharedInstance()';

describe('withFirebaseConfigureGuard', () => {
  it('accepts exactly one configure after the App Check factory', () => {
    expect(() => assertFirebaseConfigureOrder(`${factory}\n${configure}`)).not.toThrow();
  });
  it.each(['', `${factory}\n${configure}\n${configure}`, `${configure}\n${factory}`, configure])(
    'rejects missing/duplicate configure or late/missing factory: %s', (contents) => {
      expect(() => assertFirebaseConfigureOrder(contents)).toThrow('[withFirebaseConfigureGuard]');
    },
  );

  it.each([
    `// ${configure}\n${factory}\n${configure}`,
    `${factory}\n${configure} // ${configure}`,
    `/* ${configure} */\n${factory}\n${configure}`,
    `/* outer /* inner */ ${configure} */\n${factory}\n${configure}`,
    `let note = "${configure}"\n${factory}\n${configure}`,
    `let note = "escaped \\" ${configure}"\n${factory}\n${configure}`,
    `let note = """\n${configure}\n// /* not comments */\n"""\n${factory}\n${configure}`,
    `let note = #"a "quote" ${configure}"#\n${factory}\n${configure}`,
    `let note = ##"""\n"quoted" ${configure}\n"""##\n${factory}\n${configure}`,
    `let note = "https://example.invalid/*"\n${factory}\n${configure}`,
    `${factory.replace('.', '/* comment */.')}\n${configure.replace('.', '/* comment */.')}`,
    `// ${configure}\r\n${factory}\r\n${configure}`,
  ])('ignores Swift comments and string literals: %s', (contents) => {
    expect(() => assertFirebaseConfigureOrder(contents)).not.toThrow();
  });

  it.each([
    `// ${factory}\n${configure}`,
    `/* outer /* inner */ ${factory} */\n${configure}`,
    `let note = "${factory}"\n${configure}`,
    `let note = """\n${factory}\n"""\n${configure}`,
    `let note = #"${factory}"#\n${configure}`,
    `// ${factory}\n${configure}\n${factory}`,
    `${factory}\n// ${configure}`,
    `${factory}\nlet note = "${configure}"`,
    `RNFBAppCheck/* gap */Module.sharedInstance()\n${configure}`,
  ])('requires real Swift calls in the correct order: %s', (contents) => {
    expect(() => assertFirebaseConfigureOrder(contents)).toThrow('[withFirebaseConfigureGuard]');
  });

  describe.each(['objc', 'objcpp'])('%s AppDelegate', (language) => {
    const objcConfigure = '[FIRApp configure]';
    const objcFactory = '[RNFBAppCheckModule sharedInstance]';

    it.each([
      `${objcFactory};\n${objcConfigure};`,
      `// ${objcConfigure}\n${objcFactory};\n${objcConfigure};`,
      `/* ${objcConfigure} */\n${objcFactory};\n${objcConfigure};`,
      `NSString *note = @"${objcConfigure}";\n${objcFactory};\n${objcConfigure};`,
      `const char *note = "${objcConfigure}";\n${objcFactory};\n${objcConfigure};`,
      `NSString *note = @"escaped \\" ${objcConfigure}";\n${objcFactory};\n${objcConfigure};`,
      `char quote = '"';\n${objcFactory};\n${objcConfigure};`,
      `[ RNFBAppCheckModule /* factory */ sharedInstance ];\n[ FIRApp /* configure */ configure ];`,
    ])('accepts one real configure after the factory: %s', (contents) => {
      expect(() => assertFirebaseConfigureOrder(contents, language)).not.toThrow();
    });

    it.each([
      '',
      `${objcFactory};\n${objcConfigure};\n${objcConfigure};`,
      `${objcConfigure};\n${objcFactory};`,
      objcConfigure,
      `// ${objcFactory}\n${objcConfigure};`,
      `/* ${objcFactory} */\n${objcConfigure};`,
      `NSString *note = @"${objcFactory}";\n${objcConfigure};`,
      `${objcFactory};\n// ${objcConfigure}`,
      `${objcFactory};\nNSString *note = @"${objcConfigure}";`,
    ])('rejects missing/duplicate configure or late/missing factory: %s', (contents) => {
      expect(() => assertFirebaseConfigureOrder(contents, language)).toThrow('[withFirebaseConfigureGuard]');
    });
  });

  it('rejects unsupported languages with a clear error', () => {
    expect(() => assertFirebaseConfigureOrder(`${factory}\n${configure}`, 'unknown'))
      .toThrow('Unsupported AppDelegate language: unknown');
  });

  describe('finalized mod language routing', () => {
    afterEach(() => jest.restoreAllMocks());

    it.each([
      ['swift', `${factory}\n${configure}`],
      ['objc', '[RNFBAppCheckModule sharedInstance];\n[FIRApp configure];'],
      ['objcpp', '[RNFBAppCheckModule sharedInstance];\n[FIRApp configure];'],
    ])('validates generated %s AppDelegate', async (language, contents) => {
      const getAppDelegate = jest.spyOn(IOSConfig.Paths, 'getAppDelegate')
        .mockReturnValue({ contents, language });
      const config = withFirebaseConfigureGuard({ name: 'GuardTest', slug: 'guard-test' });
      const mod = { modRequest: { projectRoot: '/fixture' } };
      await expect(config.mods.ios.finalized(mod)).resolves.toMatchObject(mod);
      expect(getAppDelegate).toHaveBeenCalledWith('/fixture');
    });
  });
});
