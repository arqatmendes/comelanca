import { build } from 'esbuild';
await build({
  entryPoints: ['entry.js'], bundle: true, minify: true, format: 'iife', globalName: 'FB',
  target: ['es2019', 'safari14'], outfile: '../../www/vendor/firebase.js', legalComments: 'none',
  banner: { js: '/* Firebase JS SDK (Apache-2.0) — gerado por tools/firebase/build.mjs */' }
});
console.log('ok');
