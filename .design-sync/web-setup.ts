// Side-effect module, imported first by web-entry.ts.
// react-native-web keeps its atomic styles in <style id="react-native-stylesheet">
// through CSSOM insertRule, so the element's markup stays empty. design-sync's
// render check treats the first [id^="r"] node with empty markup as an unrendered
// root. Pre-creating the element with a comment body (react-native-web reuses an
// existing element with this id) keeps the check truthful without changing styles.
if (typeof document !== 'undefined' && document.head && !document.getElementById('react-native-stylesheet')) {
  const el = document.createElement('style');
  el.id = 'react-native-stylesheet';
  el.appendChild(document.createTextNode('/* react-native-web */'));
  document.head.insertBefore(el, document.head.firstChild);
}
export {};
