const { assertFirebaseConfigureOrder } = require('../withFirebaseConfigureGuard');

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
});
