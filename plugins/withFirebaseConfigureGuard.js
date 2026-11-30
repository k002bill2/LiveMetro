/**
 * Firebase iOS 기동 불변조건: configure 1회, App Check factory가 그보다 먼저 등록.
 * RNFB app-check는 dangerous mod에서 AppDelegate 파일을 직접 쓴다.
 * withAppDelegate나 마지막 dangerous mod는 그보다 먼저 실행될 수 있으므로
 * 모든 일반 mod의 파일 쓰기가 끝난 finalized 단계에서 생성 결과를 읽는다.
 */
const { IOSConfig, withFinalizedMod } = require('@expo/config-plugins');

const assertFirebaseConfigureOrder = (contents) => {
  const configure = /\bFirebaseApp\s*\.\s*configure\s*\(\s*\)/g;
  const calls = [...contents.matchAll(configure)];
  if (calls.length !== 1) {
    throw new Error(`[withFirebaseConfigureGuard] Expected exactly 1 FirebaseApp.configure() in AppDelegate.swift; found ${calls.length}. Check Firebase plugin order.`);
  }
  const factory = contents.search(/\bRNFBAppCheckModule\s*\.\s*sharedInstance\s*\(\s*\)/);
  if (factory === -1 || factory > calls[0].index) {
    throw new Error('[withFirebaseConfigureGuard] RNFBAppCheckModule.sharedInstance() must precede FirebaseApp.configure() in AppDelegate.swift. Check Firebase plugin order.');
  }
};

const withFirebaseConfigureGuard = (config) => withFinalizedMod(config, ['ios', (mod) => {
  const { contents, language } = IOSConfig.Paths.getAppDelegate(mod.modRequest.projectRoot);
  if (language !== 'swift') {
    throw new Error('[withFirebaseConfigureGuard] Expected a Swift AppDelegate; cannot validate Firebase initialization.');
  }
  assertFirebaseConfigureOrder(contents);
  return mod;
}]);

module.exports = withFirebaseConfigureGuard;
module.exports.assertFirebaseConfigureOrder = assertFirebaseConfigureOrder;
