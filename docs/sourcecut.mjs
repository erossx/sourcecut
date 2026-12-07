/** SourceCut's dependency-free, browser and Node compatible data/export core. */
const MAX_SECONDS = 7 * 24 * 60 * 60;
const fail = (message) => { throw new Error(message); };

export function parseTime(value) {
  if (typeof value === 'number') {
    if (Number.isSafeInteger(value) && value >= 0 && value <= MAX_SECONDS) return value;
    return fail('Time must be an integer between 0 and 604800 seconds.');
  }
  if (typeof value !== 'string' || !/^\d+(?::\d{1,2}){0,2}$/.test(value.trim())) return fail('Use seconds, MM:SS, or HH:MM:SS.');
  const parts = value.trim().split(':').map(Number);
  if (parts.slice(1).some(part => part > 59)) return fail('Minutes and seconds after a colon must be below 60.');
  return parseTime(parts.reduce((total, part) => total * 60 + part, 0));
}

export function formatTime(value) {
  const seconds = parseTime(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const tail = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
}

function string(value, name, max, optional = false) {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.length > max) return fail(`${name}: expected ${optional ? 'a' : 'a nonempty'} string up to ${max} characters.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return fail(`${name}: control characters are not allowed.`);
  return value;
}

function safeUrl(value, name = 'url', optional = false) {
  const text = string(value, name, 4096, optional);
  if (optional && text === '') return '';
  let url;
  try { url = new URL(text); } catch { return fail(`${name}: use an absolute HTTP(S) URL.`); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || text !== text.trim() || /[\r\n\t]/.test(text)) return fail(`${name}: use an absolute HTTP(S) URL without credentials.`);
  return text;
}

function integerTime(value, name) {
  if (typeof value !== 'number') return fail(`${name}: expected integer seconds.`);
  try { return parseTime(value); } catch (error) { return fail(`${name}: ${error.message}`); }
}

function normalizeSource(raw, index = 0) {
  const name = `sources[${index}]`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail(`${name}: expected an object.`);
  const id = string(raw.id, `${name}.id`, 80);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)) return fail(`${name}.id: use a simple letter/number slug.`);
  const result = {
    id,
    title: string(raw.title, `${name}.title`, 300),
    publisher: string(raw.publisher, `${name}.publisher`, 160),
    url: safeUrl(raw.url, `${name}.url`),
    quote: string(raw.quote, `${name}.quote`, 3000, true),
    start: integerTime(raw.start, `${name}.start`),
    end: integerTime(raw.end, `${name}.end`),
  };
  if (result.end <= result.start) return fail(`${name}.end must be later than start.`);
  for (const key of ['sourceStart', 'sourceEnd']) {
    if (raw[key] !== undefined) result[key] = integerTime(raw[key], `${name}.${key}`);
  }
  if (result.sourceEnd !== undefined && (result.sourceStart === undefined || result.sourceEnd <= result.sourceStart)) return fail(`${name}.sourceEnd needs an earlier sourceStart.`);
  return result;
}

export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1) return fail('Project version must be 1.');
  if (!Array.isArray(raw.sources) || raw.sources.length > 500) return fail('sources: expected an array with at most 500 items.');
  const sources = raw.sources.map(normalizeSource);
  const ids = new Set();
  for (const source of sources) {
    if (ids.has(source.id)) return fail(`Duplicate source id: ${source.id}`);
    ids.add(source.id);
  }
  // Modern JS sort is stable: equal start times retain the author's order.
  sources.sort((a, b) => a.start - b.start);
  return { version: 1, title: string(raw.title, 'title', 300), videoUrl: safeUrl(raw.videoUrl, 'videoUrl', true), sources };
}

function seekUrl(value, seconds) {
  const url = new URL(safeUrl(value));
  const host = url.hostname.toLowerCase();
  const youtube = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host);
  let id;
  if (host === 'youtu.be' || host === 'www.youtu.be') id = url.pathname.split('/')[1];
  if (youtube) id = url.pathname === '/watch' ? url.searchParams.get('v') : /^\/(?:shorts|live|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  if (!id || !/^[\w-]+$/.test(id)) return value;
  const target = new URL('https://www.youtube.com/watch');
  target.searchParams.set('v', id);
  target.searchParams.set('t', `${parseTime(seconds)}s`);
  return target.href;
}

/** Original source time is independent of the finished video's start/end. */
export function sourceHref(source) {
  return source.sourceStart === undefined
    ? safeUrl(source.url)
    : seekUrl(source.url, source.sourceStart);
}

export function descriptionText(raw) {
  const project = normalizeProject(raw);
  return [project.title, '', 'Sources / 출처', ...project.sources.map(source => `${formatTime(source.start)} ${source.title} — ${source.publisher}\n${sourceHref(source)}`)].join('\n');
}

const escape = (value) => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function sourcePageHtml(raw, { localVideoFile } = {}) {
  const project = normalizeProject(raw);
  let localVideoUrl = '';
  if (localVideoFile !== undefined) {
    if (typeof localVideoFile !== 'string' || !/^[^/\\:?#\u0000-\u001f]+\.(mp4|webm|ogv)$/i.test(localVideoFile)) {
      return fail('Use the video filename without a folder, ending in .mp4, .webm, or .ogv.');
    }
    localVideoUrl = `./${encodeURIComponent(localVideoFile)}`;
  }
  const videoHref = (seconds) => {
    if (localVideoUrl) return `${localVideoUrl}#t=${seconds}`;
    const url = new URL(project.videoUrl);
    // Media fragments are only added to the explicitly supplied finished video.
    if (/\.(mp4|webm|ogv)$/i.test(url.pathname)) { url.hash = `t=${seconds}`; return url.href; }
    return seekUrl(project.videoUrl, seconds);
  };
  const entries = project.sources.map(source => {
    const watch = project.videoUrl || localVideoUrl
      ? ` · <a href="${escape(videoHref(source.start))}"${localVideoUrl ? ` data-seek="${source.start}"` : ''}>Watch this segment / 영상 보기</a>`
      : '';
    return `<article id="${escape(source.id)}"><p class="time">${formatTime(source.start)}–${formatTime(source.end)}${watch}</p><h2>${escape(source.title)}</h2><p>${escape(source.publisher)}</p>${source.quote ? `<blockquote>${escape(source.quote)}</blockquote>` : ''}<a href="${escape(sourceHref(source))}">Original source / 원문${source.sourceStart !== undefined ? ` · ${formatTime(source.sourceStart)}` : ''}</a><p class="url">${escape(source.url)}</p></article>`;
  }).join('\n');
  const player = localVideoUrl
    ? `<video id="sourcecut-review" controls playsinline preload="metadata" src="${escape(localVideoUrl)}"></video>`
    : '';
  const playerScript = localVideoUrl ? `<script>
    const video = document.getElementById('sourcecut-review');
    document.querySelectorAll('[data-seek]').forEach(link => {
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || video.error) return;
        event.preventDefault();
        video.currentTime = Number(link.dataset.seek);
        video.scrollIntoView({ block: 'nearest' });
        video.play().catch(() => {});
      });
    });
  </script>` : '';
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escape(project.title)} — Sources</title><style>body{margin:0;background:#0b1424;color:#eef5ff;font:17px/1.65 system-ui,sans-serif}main{max-width:900px;margin:auto;padding:48px 24px}h1{line-height:1.2}video{display:block;width:100%;background:#06101e;border-radius:10px;margin-bottom:24px}article{border-top:1px solid #33445b;padding:24px 0}h2{font-size:24px;margin:8px 0}a{color:#66e2ce}blockquote{border-left:3px solid #66e2ce;margin:20px 0;padding-left:18px;white-space:pre-wrap}.time,.url{color:#afc0d5}.url{font-size:13px;overflow-wrap:anywhere}</style></head><body><main><h1>${escape(project.title)}</h1><p>Sources / 출처 · ${project.sources.length}</p>${player}${entries}</main>${playerScript}</body></html>\n`;
}

// Conservative glyph-width budget: full-width Korean/CJK and emoji use 1 unit,
// Latin characters use 0.6. Text is capped with an ellipsis; SVG never overflows.
function lines(text, width, count) {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  const result = [];
  let start = 0;
  while (start < chars.length && result.length < count) {
    const finalLine = result.length + 1 === count;
    let end = start;
    let lastSpace = -1;
    let units = 0;
    while (end < chars.length) {
      const size = /[\u0000-\u00ff]/.test(chars[end]) ? 0.6 : 1;
      if (units + size > width) break;
      if (chars[end] === ' ') lastSpace = end;
      units += size;
      end += 1;
    }
    if (end < chars.length && lastSpace > start && chars[end] !== ' ') {
      end = lastSpace;
    } else if (end < chars.length && finalLine) {
      end = Math.max(start + 1, end - 2);
    }
    const suffix = finalLine && end < chars.length ? '…' : '';
    result.push(chars.slice(start, end).join('').trimEnd() + suffix);
    start = end;
    while (chars[start] === ' ') start += 1;
  }
  return result.length ? result : [''];
}

export function cardSvg(raw, { language = 'ko', placement = 'bottom' } = {}) {
  const source = normalizeSource(raw);
  if (!['top', 'bottom'].includes(placement)) return fail('placement must be top or bottom.');
  const label = language === 'en' ? 'SOURCE' : '출처';
  const origin = source.sourceStart === undefined ? '' : ` · ${formatTime(source.sourceStart)}${source.sourceEnd === undefined ? '' : `–${formatTime(source.sourceEnd)}`}`;
  if (placement === 'top') {
    const metadata = lines(`${label} · ${source.publisher}${origin}`, 27, 1)[0];
    const quote = lines(source.quote || source.title, 23, 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-label="${escape(source.title)}"><title>${escape(source.title)}</title><g font-family="Noto Sans KR, Apple SD Gothic Neo, Malgun Gothic, Arial, sans-serif"><rect x="1230" y="54" width="602" height="160" rx="18" fill="#0b1424" fill-opacity=".96"/><rect x="1230" y="74" width="5" height="120" rx="2" fill="#64e3ca"/><text x="1254" y="88" fill="#64e3ca" font-size="20" font-weight="700">${escape(metadata)}</text>${quote.map((line, index) => `<text x="1254" y="${127 + index * 34}" fill="#ffffff" font-size="23" font-weight="600">${escape(line)}</text>`).join('')}<text x="1254" y="193" fill="#aebfd3" font-size="17">${escape(lines(source.title, 31, 1)[0])}</text></g></svg>\n`;
  }
  const metadata = lines(`${source.publisher}${origin}`, 17, 1)[0];
  const title = lines(source.title, 48, 1)[0];
  const quote = lines(source.quote || source.title, 37, 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" role="img" aria-label="${escape(source.title)}"><title>${escape(source.title)}</title><g font-family="Noto Sans KR, Apple SD Gothic Neo, Malgun Gothic, Arial, sans-serif"><rect x="88" y="806" width="1744" height="198" rx="22" fill="#0b1424" fill-opacity=".96"/><rect x="88" y="828" width="6" height="154" rx="3" fill="#64e3ca"/><text x="120" y="849" fill="#64e3ca" font-size="21" font-weight="700">${label}</text><text x="120" y="888" fill="#eef5ff" font-size="25" font-weight="600">${escape(metadata)}</text><text x="120" y="931" fill="#aebfd3" font-size="21">${formatTime(source.start)}–${formatTime(source.end)}</text><path d="M590 834V976" stroke="#34465e"/><text x="624" y="850" fill="#aebfd3" font-size="23">${escape(title)}</text>${quote.map((line, index) => `<text x="624" y="${900 + index * 42}" fill="#ffffff" font-size="30" font-weight="600">${escape(line)}</text>`).join('')}</g></svg>\n`;
}
