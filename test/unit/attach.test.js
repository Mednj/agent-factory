// Files you attach in the conversation with the manager: what may go, what the manager reads, and what the work gets.
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), { Readable } = require('stream'), { pathToFileURL } = require('url');
const desk = require('../../desk'), talk = require('../../talk'), runner = require('../../runner');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'af-attach-')); desk.init(T, []); test.after(() => fs.rmSync(T, { recursive: true, force: true }));
const send = (name, body) => { const r = Readable.from([Buffer.from(body)]); r.headers = {}; return desk.receive(r, name); };
function zip(files) { // a small zip file, the way Word and Excel write theirs
  const local = [], central = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), data = zlib.deflateRawSync(Buffer.from(text)), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(text.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(text.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(h, n, data); central.push(c, n); at += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(central.length / 2, 8); e.writeUInt16LE(central.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...local, cd, e]);
}
test('pictures, PDFs and documents can go; other files get a friendly reason, the same in the window and the factory', async () => {
  const ui = await import(pathToFileURL(path.join(__dirname, '../../public/attach.js')).href);
  for (const [name, size, ok] of [['photo.PNG', 1e5, true], ['scan.jpeg', 1e5, true], ['plan.pdf', 5e6, true], ['brief.docx', 2e4, true], ['prices.xlsx', 2e4, true], ['notes.md', 30, true], ['data.csv', 30, true], ['setup.exe', 1e5, false], ['film.mp4', 1e5, false], ['huge.pdf', 21e6, false], ['empty.txt', 0, false], ['old.doc', 1e4, false]]) {
    assert.strictEqual(!ui.fits(name, size), ok, name); assert.strictEqual(desk.fits(name, size), ui.fits(name, size), name);
  }
  assert.match(ui.fits('setup.exe', 1), /“setup\.exe” can’t be attached here\. You can attach pictures .*PDFs and documents/); assert.match(ui.fits('huge.pdf', 21e6), /21\.0 MB, too big to attach\. Files can be up to 20 MB each/); assert.match(ui.fits('old.doc', 9), /old Word file .*Save it as \.docx or as a PDF/);
});
test('the words inside Word, Excel and PowerPoint files are written next to them, so the manager can read them', async () => {
  const docx = await send('brief.docx', zip({ 'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Make the shop</w:t></w:r><w:r><w:t xml:space="preserve"> blue &amp; fast</w:t></w:r></w:p><w:p><w:r><w:t>Second line</w:t></w:r></w:p></w:body></w:document>' }));
  const xlsx = await send('prices.xlsx', zip({ 'xl/sharedStrings.xml': '<sst><si><t>Item</t></si><si><t>Price</t></si><si><t>Tea</t></si></sst>', 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>4.5</v></c></row></sheetData></worksheet>' }));
  const pptx = await send('pitch.pptx', zip({ 'ppt/slides/slide2.xml': '<p:sld><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>', 'ppt/slides/slide1.xml': '<p:sld><a:p><a:r><a:t>First</a:t></a:r></a:p></p:sld>' }));
  const [d, x, p] = desk.forTalk([docx.id, xlsx.id, pptx.id]); assert.deepStrictEqual([d.kind, x.kind, p.kind], ['document', 'document', 'document']);
  assert.strictEqual(fs.readFileSync(d.text, 'utf8'), 'Make the shop blue & fast\nSecond line'); assert.strictEqual(fs.readFileSync(x.text, 'utf8'), '--- Sheet 1 ---\nItem\tPrice\nTea\t4.5'); assert.match(fs.readFileSync(p.text, 'utf8'), /Slide 1 ---\nFirst[\s\S]*Slide 2 ---\nSecond/);
  assert.match(desk.attach('Use this', [docx.id]).text, /brief\.docx \(its text, easier to read: .*brief\.docx\.text\.txt\)/, 'agents get the text too');
  const broken = await send('broken.docx', 'not a zip'); assert.strictEqual(desk.forTalk([broken.id])[0].text, '', 'a broken document still goes, without text');
});
test('the factory checks the files of a message again', async () => {
  const exe = await send('setup.exe', 'MZ'), pic = await send('shot.png', 'png'), txt = await send('notes.txt', 'hi');
  assert.throws(() => desk.forTalk([exe.id]), /“setup\.exe” can’t be attached here/); assert.throws(() => desk.forTalk(['0b0d7e4c-0000-4000-8000-000000000000']), /gone\. Attach it again/); assert.throws(() => desk.forTalk(['../../server.js']), /gone/);
  assert.throws(() => desk.forTalk(Array(11).fill(pic.id)), /up to 10 files/); assert.deepStrictEqual(desk.forTalk(undefined), []);
  assert.strictEqual(desk.picture(pic.id), desk.forTalk([pic.id])[0].path); assert.strictEqual(desk.picture(txt.id), null, 'only pictures are shown in the window'); assert.strictEqual(desk.picture('../x'), null);
});
test('the manager reads what you attached, the conversation keeps it, and the work it starts gets the files', async () => {
  const H = fs.mkdtempSync(path.join(T, 'home-')), was = runner.quick, calls = [], given = []; talk.init(H);
  const pic = await send('mockup.png', 'png'), pdf = await send('spec.pdf', '%PDF'), files = desk.forTalk([pic.id, pdf.id]);
  const d = { name: 'shop', about: '', agents: [], tasks: [], reviews: [], code: null, limit: 0, next: { on: true, state: 'empty', text: '', pieces: [], deploys: [], had: [] } };
  const say = async (said, result) => { runner.quick = async (args, o) => (calls.push({ args, input: o.input }), { out: JSON.stringify({ result }), err: '' }); await talk.ask('k', H, said, async () => d, () => { }, () => { }, async (goal, words, on, ids) => given.push({ goal, words, ids })); return talk.log('k'); };
  try {
    let l = await say({ text: 'Build the page like this', files }, 'It shows a blue header.\n>> start: Build the product page like the mockup, following the spec');
    const me = l.at(-2), c = calls[0]; assert.deepStrictEqual(me.files, [{ id: pic.id, name: 'mockup.png', size: 3, kind: 'picture' }, { id: pdf.id, name: 'spec.pdf', size: 4, kind: 'pdf' }], 'the message keeps its files, without paths');
    assert.deepStrictEqual(c.args.slice(0, 3), ['--add-dir', path.dirname(files[0].path), path.dirname(files[1].path)], 'the manager may read them'); assert.match(c.input, /FILES THE OWNER ATTACHED TO THIS MESSAGE[\s\S]*- mockup\.png \(picture\): .*mockup\.png\n- spec\.pdf \(pdf\)/);
    assert.deepStrictEqual(given, [{ goal: 'Build the product page like the mockup, following the spec', words: 'Build the page like this', ids: [pic.id, pdf.id] }], 'the work it starts gets the files');
    l = await say({ text: '', files: [] }, 'x').catch(e => e); assert.match(l.message, /Write something first/);
    l = await say({ text: '', files: [files[0]] }, 'A mockup.'); assert.strictEqual(l.at(-2).text, ''); assert.match(calls.at(-1).input, /The owner says:\nLook at the files I attached/);
    l = await say('And add a task for the footer', 'Sure.\n>> task: Add the footer from the mockup\n>> goal: Also a dark theme'); const c2 = calls.at(-1);
    assert.match(c2.input, /Owner: Build the page like this \[attached: mockup\.png, spec\.pdf\]/); assert.match(c2.input, /FILES ATTACHED EARLIER IN THIS CONVERSATION[\s\S]*spec\.pdf/); assert.ok(c2.args.includes('--add-dir'), 'earlier files can be read again');
    assert.deepStrictEqual(l.at(-1).do.map(o => [o.what, o.files?.length]), [['task', 2], ['goal', 2]], 'proposed work takes the files along');
  } finally { runner.quick = was; talk.init(''); }
});
