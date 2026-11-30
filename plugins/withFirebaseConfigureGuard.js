/**
 * Firebase iOS 기동 불변조건: configure 1회, App Check factory가 그보다 먼저 등록.
 * RNFB app-check는 dangerous mod에서 AppDelegate 파일을 직접 쓴다.
 * withAppDelegate나 마지막 dangerous mod는 그보다 먼저 실행될 수 있으므로
 * 모든 일반 mod의 파일 쓰기가 끝난 finalized 단계에서 생성 결과를 읽는다.
 */
const { IOSConfig, withFinalizedMod } = require('@expo/config-plugins');

// Mask rather than delete so tokens cannot join across comments and offsets stay stable.
const maskCommentsAndStrings = (contents, language) => {
  const masked = contents.split('');
  let index = 0;
  while (index < contents.length) {
    const start = index;
    if (contents.startsWith('//', index)) {
      index += 2;
      while (index < contents.length && !/[\r\n]/.test(contents[index])) index += 1;
    } else if (contents.startsWith('/*', index)) {
      index += 2;
      let depth = 1;
      while (index < contents.length && depth > 0) {
        if (language === 'swift' && contents.startsWith('/*', index)) {
          depth += 1;
          index += 2;
        } else if (contents.startsWith('*/', index)) {
          depth -= 1;
          index += 2;
        } else {
          index += 1;
        }
      }
    } else {
      // Swift extended delimiters (#"..."#) may contain unescaped quotes.
      let quoteIndex = index;
      if (language === 'swift') {
        while (contents[quoteIndex] === '#') quoteIndex += 1;
      }
      const quote = contents[quoteIndex];
      if (quote !== '"' && !(language !== 'swift' && quote === "'")) {
        index += 1;
        continue;
      }
      const hashes = contents.slice(index, quoteIndex);
      const delimiter = language === 'swift' && contents.startsWith('"""', quoteIndex)
        ? '"""' : quote;
      const closing = delimiter + hashes;
      const escape = '\\' + hashes;
      index = quoteIndex + delimiter.length;
      while (index < contents.length) {
        if (contents.startsWith(escape, index)) {
          index += escape.length + 1;
        } else if (contents.startsWith(closing, index)) {
          index += closing.length;
          break;
        } else {
          index += 1;
        }
      }
    }
    for (let offset = start; offset < Math.min(index, contents.length); offset += 1) {
      if (!/[\r\n]/.test(contents[offset])) masked[offset] = ' ';
    }
  }
  return masked.join('');
};

const assertFirebaseConfigureOrder = (contents, language = 'swift') => {
  if (!['swift', 'objc', 'objcpp'].includes(language)) {
    throw new Error(`[withFirebaseConfigureGuard] Unsupported AppDelegate language: ${language}. Cannot validate Firebase initialization.`);
  }
  const swift = language === 'swift';
  const fileName = `AppDelegate.${swift ? 'swift' : language === 'objc' ? 'm' : 'mm'}`;
  const configureName = swift ? 'FirebaseApp.configure()' : '[FIRApp configure]';
  const factoryName = swift ? 'RNFBAppCheckModule.sharedInstance()' : '[RNFBAppCheckModule sharedInstance]';
  const configure = swift
    ? /\bFirebaseApp\s*\.\s*configure\s*\(\s*\)/g
    : /\[\s*FIRApp\s+configure\s*\]/g;
  const factoryPattern = swift
    ? /\bRNFBAppCheckModule\s*\.\s*sharedInstance\s*\(\s*\)/
    : /\[\s*RNFBAppCheckModule\s+sharedInstance\s*\]/;
  const code = maskCommentsAndStrings(contents, language);
  const calls = [...code.matchAll(configure)];
  if (calls.length !== 1) {
    throw new Error(`[withFirebaseConfigureGuard] Expected exactly 1 ${configureName} in ${fileName}; found ${calls.length}. Check Firebase plugin order.`);
  }
  const factory = code.search(factoryPattern);
  if (factory === -1 || factory > calls[0].index) {
    throw new Error(`[withFirebaseConfigureGuard] ${factoryName} must precede ${configureName} in ${fileName}. Check Firebase plugin order.`);
  }
};

const withFirebaseConfigureGuard = (config) => withFinalizedMod(config, ['ios', (mod) => {
  const { contents, language } = IOSConfig.Paths.getAppDelegate(mod.modRequest.projectRoot);
  assertFirebaseConfigureOrder(contents, language);
  return mod;
}]);

module.exports = withFirebaseConfigureGuard;
module.exports.assertFirebaseConfigureOrder = assertFirebaseConfigureOrder;
