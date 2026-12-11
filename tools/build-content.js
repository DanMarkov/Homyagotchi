#!/usr/bin/env node
const fs = require('fs');
// content/lessons.js — единственный источник уроков (редактируется напрямую, игра грузит его через window.__LESSONS__).
const pairs = [['content/content.json', 'content/content.js', '__CONTENT__']];
for (const [src, dst, key] of pairs) {
  const data = JSON.parse(fs.readFileSync(src, 'utf8'));
  fs.writeFileSync(dst, 'window.' + key + ' = ' + JSON.stringify(data, null, 2) + ';\n');
  console.log(src, '->', dst);
}
