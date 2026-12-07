import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTime, normalizeProject, sourceHref, descriptionText, sourcePageHtml, cardSvg } from '../docs/sourcecut.mjs';

const source = (overrides = {}) => ({ id: 'news-1', title: 'AI & 뉴스', publisher: 'Example', url: 'https://example.com/news?a=1&b=2', quote: '직접 확인한 인용문', start: 10, end: 25, ...overrides });
const project = (sources = [source()]) => ({ version: 1, title: 'Today’s AI', sources });

test('time conversion, hours, and invalid boundaries', () => {
  assert.equal(parseTime('01:02:03'), 3723);
  assert.equal(parseTime('90:02'), 5402);
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(3723), '1:02:03');
  for (const bad of [-1, 1.5, NaN, Infinity, 604801, '1:60', '1:99:00', '', '  ', '1e3', '1:2:3:4']) assert.throws(() => parseTime(bad));
});

test('normalization preserves data, origin times and stable chronology without mutation', () => {
  const raw = project([source({ id: 'later', start: 50, end: 60 }), source({ id: 'first', sourceStart: 120, sourceEnd: 130 }), source({ id: 'same' })]);
  const before = structuredClone(raw);
  const result = normalizeProject(raw);
  assert.deepEqual(raw, before);
  assert.deepEqual(result.sources.map(s => s.id), ['first', 'same', 'later']);
  assert.equal(result.sources[0].sourceStart, 120);
  assert.equal(result.sources[0].quote, raw.sources[1].quote);
  assert.equal(result.videoUrl, '');
  assert.notEqual(result.sources[0], raw.sources[1]);
});

test('invalid project fields, IDs, origin intervals and URLs fail safely', () => {
  assert.throws(() => normalizeProject(project([source(), source()])), /Duplicate/);
  for (const override of [{id:'x" onclick="x'}, {end:10}, {start:'0:10'}, {sourceEnd:20}, {sourceStart:10,sourceEnd:9}, {url:'javascript:alert(1)'}, {url:'/relative'}, {url:'data:text/html,hi'}, {url:'https://name:pass@example.com'}, {publisher:''}, {quote:'bad\u0000text'}]) assert.throws(() => normalizeProject(project([source(override)])));
  assert.throws(() => normalizeProject({...project(), videoUrl:'file:///tmp/foo'}));
  assert.throws(() => normalizeProject({...project(), version:2}));
});

test('all YouTube source forms normalize time without using finished-video time', () => {
  for (const url of ['https://youtu.be/abc_123?t=99', 'https://www.youtube.com/watch?v=abc_123&t=99#t=30', 'https://youtube.com/shorts/abc_123', 'https://youtube.com/live/abc_123', 'https://www.youtube-nocookie.com/embed/abc_123']) {
    assert.equal(sourceHref(source({url, sourceStart:75})), 'https://www.youtube.com/watch?v=abc_123&t=75s');
  }
  assert.equal(sourceHref(source({url:'https://youtu.be/abc_123'})), 'https://youtu.be/abc_123');
  assert.equal(sourceHref(source({url:'https://youtu.be/abc_123?t=99'})), 'https://youtu.be/abc_123?t=99');
  assert.equal(sourceHref(source()), source().url);
  assert.equal(sourceHref(source({url:'https://youtube.com.evil.example/watch?v=x'})), 'https://youtube.com.evil.example/watch?v=x');
});

test('plain descriptions contain exact quotes-free source attribution and timeline stamps', () => {
  const text = descriptionText(project());
  assert.match(text, /0:10 AI & 뉴스 — Example/);
  assert.ok(text.includes(source().url));
});

test('offline HTML escapes untrusted data and builds separate finished-video seek links', () => {
  const raw = {...project([source({title:'<script>alert("x")</script>',quote:'"</blockquote><img src=x onerror=alert(1)>',url:'https://example.com/?q="&a=1'})]), videoUrl:'https://youtu.be/final_123'};
  const html = sourcePageHtml(raw);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('q=&quot;&amp;a=1'));
  assert.ok(html.includes('v=final_123&amp;t=10s'));
  assert.ok(!html.includes('<script src='));
  assert.ok(sourcePageHtml({...project(),videoUrl:'https://example.com/demo.mp4'}).includes('https://example.com/demo.mp4#t=10'));
});

test('local review page uses one sibling video and preserves the original source link', () => {
  const html = sourcePageHtml(project(), {localVideoFile: 'SourceCut Review.mp4'});
  assert.ok(html.includes('<video id="sourcecut-review"'));
  assert.ok(html.includes('src="./SourceCut%20Review.mp4"'));
  assert.ok(html.includes('href="./SourceCut%20Review.mp4#t=10" data-seek="10"'));
  assert.ok(html.includes('https://example.com/news?a=1&amp;b=2'));
  assert.throws(() => sourcePageHtml(project(), {localVideoFile: '../private.mp4'}));
  assert.throws(() => sourcePageHtml(project(), {localVideoFile: 'clip.html'}));
});

test('transparent SVG has bounded captions, escapes data and preserves original timestamp', () => {
  const svg = cardSvg(source({publisher:'Example',sourceStart:63,quote:'한'.repeat(1000),title:'<script> & "title"'}));
  assert.match(svg, /width="1920" height="1080"/);
  assert.match(svg, /Example · 1:03/);
  assert.ok(svg.includes('&lt;script&gt; &amp; &quot;title&quot;'));
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('…'));
  assert.ok(svg.length < 4000);
  assert.ok(!svg.includes('<rect x="0"'));
  assert.ok(cardSvg(source(),{language:'en'}).includes('>SOURCE</text>'));
  assert.ok(cardSvg(source(),{placement:'top'}).includes('x="1230" y="54" width="602" height="160"'));
});
