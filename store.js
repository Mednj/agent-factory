// Small files in the .agent-factory folder: tasks, reviews, experience, themes, the night shift.
'use strict';
const fs = require('fs'), path = require('path');
let home = ''; const data = {};
exports.init = h => { home = h; fs.mkdirSync(h, { recursive: true }); };
exports.get = (name, first) => {
  if (data[name]) return data[name]; const f = path.join(home, name + '.json');
  try { return data[name] = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') try { fs.renameSync(f, f + '.damaged'); } catch { } return data[name] = first; }
};
exports.save = name => { const f = path.join(home, name + '.json'); try { fs.writeFileSync(f + '.new', JSON.stringify(data[name])); fs.renameSync(f + '.new', f); } catch (e) { console.error(`Couldn't save ${name}: ${e.message}`); } };
exports.set = (name, value) => { data[name] = value; exports.save(name); };
