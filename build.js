'use strict';
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const wrap = source => `(()=>{const module={exports:{}};${source}\nreturn module.exports;})()`;
const stripRequire = (source, target) =>
 source.replace(new RegExp(`^\\s*const\\s+[A-Za-z0-9_$]+\\s*=\\s*require\\(['"]${target}['"]\\);\\s*$`, 'm'), '');

const vendor =
 '(()=>{const exports={};const module={exports};' +
 read('node_modules/diff/dist/diff.min.js') +
 ';return module.exports;})()';

let source = read('plugin.js');
source = source.replace(
 /const\s+M\s*=\s*require\(['"]\.\/merge['"]\);/,
 `const M=${wrap(read('merge.js').replace("require('diff')", vendor))};`
);
source = source.replace(
 /const\s+C\s*=\s*require\(['"]\.\/core['"]\);/,
 `const C=${wrap(read('core.js'))};`
);
source = source.replace(
 /const\s+Store\s*=\s*require\(['"]\.\/store['"]\);/,
 `const Store=${wrap(stripRequire(read('store.js'), '\\./core'))};`
);
source = source.replace(
 /const\s+Agent\s*=\s*require\(['"]\.\/agent['"]\);/,
 `const Agent=${wrap(stripRequire(read('agent.js'), '\\./core'))};`
);
source = source.replace(
 /const\s+Selection\s*=\s*require\(['"]\.\/selection['"]\);/,
 `const Selection=${wrap(read('selection.js'))};`
);
source = source.replace(
 /const\s+UI\s*=\s*require\(['"]\.\/ui['"]\);/,
 `const UI=${wrap(stripRequire(read('ui.js'), '\\./merge'))};`
);
source = source.replace(
 /const\s+Markers\s*=\s*require\(['"]\.\/annotations['"]\);/,
 `const Markers=${wrap(stripRequire(stripRequire(read('annotations.js'), '\\./core'), '\\./merge'))};`
);

fs.writeFileSync(path.join(__dirname, 'main.js'), '/* Bundled jsdiff: see THIRD_PARTY_LICENSES.txt */\n' + source);
fs.copyFileSync(path.join(__dirname, 'node_modules/diff/LICENSE'), path.join(__dirname, 'THIRD_PARTY_LICENSES.txt'));
console.log('Built main.js with bundled diff 9.0.0.');
