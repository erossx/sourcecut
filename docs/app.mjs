import {
  normalizeProject,
  parseTime,
  formatTime,
  sourceHref,
  descriptionText,
  sourcePageHtml,
  cardSvg,
} from "./sourcecut.mjs";

const $ = (selector) => document.querySelector(selector);
const video = $("#video");
const state = {
  project: { version: 1, title: "Untitled project", videoUrl: "", sources: [] },
  demo: false,
  localUrl: null,
  hasMedia: false,
  editId: null,
  activeId: null,
  duration: 24,
  dirty: false,
};
let noticeTimer;
let demoRequest;
function notify(message, error = false) {
  clearTimeout(noticeTimer);
  const el = $("#notice");
  el.textContent = message;
  el.classList.toggle("error", error);
  el.hidden = false;
  noticeTimer = setTimeout(
    () => {
      el.hidden = true;
    },
    error ? 9000 : 4500,
  );
}
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function externalIcon() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", "M11 3h6v6M17 3l-9 9M8 4H3v13h13v-5");
  svg.append(path);
  return svg;
}
function mediaDuration() {
  return Number.isFinite(video.duration) && video.duration > 0
    ? video.duration
    : Math.max(24, ...state.project.sources.map((s) => s.end));
}
function selectSource(source) {
  if (state.hasMedia) {
    video.currentTime = Math.min(source.start, mediaDuration());
  } else {
    notify(
      "Choose a video to preview this source at " +
        formatTime(source.start) +
        ".",
    );
  }
  renderProgress(source.start);
}
function renderSources() {
  const list = $("#source-list");
  list.replaceChildren();
  $("#source-count").textContent = String(
    state.project.sources.length,
  ).padStart(2, "0");
  $("#sources-empty").hidden = state.project.sources.length !== 0;
  state.project.sources.forEach((source, index) => {
    const row = element("article", "source-row");
    row.dataset.id = source.id;
    const top = element("div", "source-top");
    const time = element(
      "button",
      "source-time",
      formatTime(source.start) + " – " + formatTime(source.end),
    );
    time.type = "button";
    time.setAttribute(
      "aria-label",
      "Jump to " + formatTime(source.start) + ": " + source.title,
    );
    time.addEventListener("click", () => selectSource(source));
    top.append(
      time,
      element("span", "source-index", String(index + 1).padStart(2, "0")),
    );
    const heading = element("h3", "", source.title);
    const publisher = element("p", "source-publisher", source.publisher);
    const quote = element("p", "source-quote", source.quote);
    const bottom = element("div", "source-bottom");
    const link = element("a", "original-link", "Original");
    link.href = sourceHref(source);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = "Open original: " + source.publisher;
    link.append(externalIcon());
    const edit = element("button", "text-button edit-source", "Edit");
    edit.type = "button";
    edit.setAttribute("aria-label", "Edit " + source.title);
    edit.addEventListener("click", () => openSource(source));
    bottom.append(link, edit);
    row.append(top, heading, publisher, quote, bottom);
    list.append(row);
  });
  renderTimeline();
  renderProgress();
}
function renderTimeline() {
  state.duration = mediaDuration();
  $("#duration").textContent = formatTime(Math.floor(state.duration));
  $("#seek").max = String(state.duration);
  const timeline = $("#timeline");
  timeline.replaceChildren();
  state.project.sources.forEach((source, index) => {
    if (source.start >= state.duration) return;
    const marker = element(
      "button",
      "timeline-segment",
      formatTime(source.start) + " – " + formatTime(source.end),
    );
    marker.type = "button";
    marker.dataset.id = source.id;
    marker.style.left = (source.start / state.duration) * 100 + "%";
    marker.style.width =
      ((Math.min(source.end, state.duration) - source.start) / state.duration) *
        100 +
      "%";
    marker.title = source.title;
    marker.setAttribute(
      "aria-label",
      "Jump to source " + (index + 1) + ": " + source.title,
    );
    marker.addEventListener("click", () => selectSource(source));
    timeline.append(marker);
  });
  const ticks = $("#timeline-ticks");
  ticks.replaceChildren();
  for (let i = 0; i < 5; i++)
    ticks.append(
      element("span", "", formatTime(Math.floor((state.duration * i) / 4))),
    );
}
function renderProgress(forcedTime) {
  const time = forcedTime ?? video.currentTime ?? 0;
  $("#current-time").textContent = formatTime(Math.max(0, Math.floor(time)));
  const seek = $("#seek");
  seek.value = String(time);
  seek.style.setProperty(
    "--progress",
    Math.min(100, (time / state.duration) * 100) + "%",
  );
  seek.setAttribute(
    "aria-valuetext",
    formatTime(Math.max(0, Math.floor(time))),
  );
  const active = state.project.sources.find(
    (source) => time >= source.start && time < source.end,
  );
  state.activeId = active?.id ?? null;
  document
    .querySelectorAll(".source-row,.timeline-segment")
    .forEach((el) =>
      el.classList.toggle("active", el.dataset.id === state.activeId),
    );
  const overlay = $("#source-overlay");
  overlay.hidden = state.demo || !active || !state.hasMedia;
  if (active && !overlay.hidden) {
    $("#overlay-publisher").textContent = active.publisher;
    $("#overlay-title").textContent = active.title;
    $("#overlay-time").textContent =
      formatTime(active.start) + "–" + formatTime(active.end);
    $("#overlay-quote").textContent = active.quote || active.title;
  }
}
function renderProject() {
  $("#project-title").textContent = state.project.title;
  $("#media-label").textContent = state.demo
    ? "DEMO PROJECT"
    : state.hasMedia
      ? "LOCAL PREVIEW"
      : "YOUR PROJECT";
  renderSources();
}
function revokeLocal() {
  if (state.localUrl) {
    URL.revokeObjectURL(state.localUrl);
    state.localUrl = null;
  }
}
function setMedia(src, { demo = false, local = false } = {}) {
  if (!demo) demoRequest?.abort();
  video.pause();
  video.preload = demo ? "auto" : "metadata";
  revokeLocal();
  state.demo = demo;
  state.hasMedia = Boolean(src);
  if (local) state.localUrl = src;
  video.removeAttribute("src");
  if (src) video.src = src;
  video.poster = demo ? "./demo-poster.jpg" : "";
  video.load();
  $("#empty-preview").hidden = Boolean(src);
  $("#play").disabled = !src;
  $("#big-play").hidden = !src;
  $("#seek").disabled = !src;
  $("#mute").disabled = !src;
  $("#fullscreen").disabled = !src;
  renderProject();
}
async function loadDemo() {
  demoRequest?.abort();
  const request = new AbortController();
  demoRequest = request;
  try {
    const [metadata, footage] = await Promise.all([
      fetch("./demo.json", { signal: request.signal }),
      fetch("./demo.mp4", { signal: request.signal }),
    ]);
    if (!metadata.ok || !footage.ok) throw new Error("Demo files could not be loaded.");
    const [project, bytes] = await Promise.all([metadata.json(), footage.arrayBuffer()]);
    if (request.signal.aborted) return;
    const validated = normalizeProject(project);
    // A small bundled clip can seek on static hosts without HTTP range support.
    const mediaUrl = URL.createObjectURL(new Blob([bytes], { type: "video/mp4" }));
    state.project = validated;
    state.dirty = false;
    setMedia(mediaUrl, { demo: true, local: true });
  } catch (error) {
    if (request.signal.aborted) return;
    if (!state.hasMedia) setMedia("");
    notify(error.message + " Serve this folder over HTTP to use the demo.", true);
  } finally {
    if (demoRequest === request) demoRequest = null;
  }
}
function updatePlayback() {
  const playing = !video.paused && !video.ended;
  $("#video-frame").classList.toggle("playing", playing);
  $("#play").setAttribute("aria-label", playing ? "Pause" : "Play");
  $("#play-icon path").setAttribute(
    "d",
    playing ? "M6 5h4v14H6ZM14 5h4v14h-4Z" : "m8 5 12 7-12 7Z",
  );
}
async function togglePlay() {
  if (!state.hasMedia) return;
  if (video.paused) {
    try {
      await video.play();
    } catch {
      notify(
        "This video could not play. Choose a browser-compatible MP4 or WebM file.",
        true,
      );
    }
  } else video.pause();
}
video.addEventListener("timeupdate", () => renderProgress());
video.addEventListener("loadedmetadata", () => {
  renderTimeline();
  renderProgress();
});
["play", "pause", "ended"].forEach((event) =>
  video.addEventListener(event, updatePlayback),
);
video.addEventListener("error", () => {
  if (state.hasMedia)
    notify(
      "Video could not load. Choose an MP4 or WebM file, or reload the demo.",
      true,
    );
});
$("#play").addEventListener("click", togglePlay);
$("#big-play").addEventListener("click", togglePlay);
video.addEventListener("click", togglePlay);
$("#seek").addEventListener("input", (event) => {
  if (state.hasMedia) video.currentTime = Number(event.target.value);
  renderProgress(Number(event.target.value));
});
$("#mute").addEventListener("click", () => {
  video.muted = !video.muted;
  $("#mute").setAttribute("aria-pressed", String(video.muted));
  $("#mute").setAttribute(
    "aria-label",
    video.muted ? "Unmute audio" : "Mute audio",
  );
});
$("#fullscreen").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if ($("#video-frame").requestFullscreen)
      await $("#video-frame").requestFullscreen();
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
  } catch {
    notify("Full screen is not available in this browser.", true);
  }
});
$("#load-demo").addEventListener("click", () => {
  if (state.dirty) {
    $("#reload-dialog").showModal();
  } else loadDemo();
});
for (const selector of ["#choose-video", "#empty-video"])
  $(selector).addEventListener("click", () => $("#video-file").click());
$("#video-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (file.type && !file.type.startsWith("video/")) {
    notify("Please choose a video file.", true);
    event.target.value = "";
    return;
  }
  setMedia(URL.createObjectURL(file), { local: true });
  state.dirty = true;
  notify("Local video loaded. Source cards appear at their chosen times.");
  event.target.value = "";
});
function openSource(source) {
  const form = $("#source-form");
  form.reset();
  state.editId = source?.id ?? null;
  $("#source-dialog-title").textContent = source
    ? "Edit source"
    : "Add a source";
  $("#delete-source").hidden = !source;
  $("#source-error").hidden = true;
  for (const name of ["title", "publisher", "url", "quote"])
    form.elements[name].value = source?.[name] ?? "";
  const start = source?.start ?? Math.floor(video.currentTime || 0);
  form.elements.start.value = formatTime(start);
  form.elements.end.value = formatTime(source?.end ?? start + 6);
  for (const name of ["sourceStart", "sourceEnd"])
    form.elements[name].value =
      source?.[name] === undefined ? "" : formatTime(source[name]);
  $("#source-dialog").showModal();
}
for (const selector of ["#add-source", "#empty-add"])
  $(selector).addEventListener("click", () => openSource());
$("#source-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  try {
    const source = {
      id: state.editId ?? "source-" + crypto.randomUUID(),
      title: data.get("title").trim(),
      publisher: data.get("publisher").trim(),
      url: data.get("url").trim(),
      quote: data.get("quote").trim(),
      start: parseTime(data.get("start")),
      end: parseTime(data.get("end")),
    };
    for (const key of ["sourceStart", "sourceEnd"])
      if (data.get(key).trim()) source[key] = parseTime(data.get(key));
    const sources = state.project.sources.filter(
      (item) => item.id !== state.editId,
    );
    sources.push(source);
    state.project = normalizeProject({ ...state.project, sources });
    state.dirty = true;
    if (state.demo) {
      notify(
        "Source metadata updated. The demo video has fixed cards; choose your own video to preview edits.",
      );
    } else notify(state.editId ? "Source updated." : "Source added.");
    renderProject();
    $("#source-dialog").close();
  } catch (error) {
    $("#source-error").textContent = error.message;
    $("#source-error").hidden = false;
  }
});
$("#delete-source").addEventListener("click", () => {
  state.project = normalizeProject({
    ...state.project,
    sources: state.project.sources.filter(
      (source) => source.id !== state.editId,
    ),
  });
  state.dirty = true;
  renderProject();
  $("#source-dialog").close();
  notify("Source removed from this project.");
});
$("#project-settings").addEventListener("click", () => {
  const form = $("#project-form");
  form.elements.title.value = state.project.title;
  form.elements.videoUrl.value = state.project.videoUrl;
  $("#project-error").hidden = true;
  $("#project-dialog").showModal();
});
$("#project-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  try {
    state.project = normalizeProject({
      ...state.project,
      title: data.get("title").trim(),
      videoUrl: data.get("videoUrl").trim(),
    });
    state.dirty = true;
    renderProject();
    $("#project-dialog").close();
    notify("Project settings saved.");
  } catch (error) {
    $("#project-error").textContent = error.message;
    $("#project-error").hidden = false;
  }
});
$("#import-project").addEventListener("click", () => $("#json-file").click());
$("#json-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024)
      throw new Error("Project file must be smaller than 5 MB.");
    const project = normalizeProject(JSON.parse(await file.text()));
    state.project = project;
    state.dirty = true;
    setMedia("");
    renderProject();
    notify("Project imported. Choose its video to preview the source cards.");
  } catch (error) {
    notify("Import failed: " + error.message, true);
  }
  event.target.value = "";
});
$("#new-project").addEventListener("click", () => {
  $("#new-dialog").returnValue = "cancel";
  $("#new-dialog").showModal();
});
$("#new-dialog").addEventListener("close", () => {
  if ($("#new-dialog").returnValue !== "new") return;
  state.project = {
    version: 1,
    title: "Untitled project",
    videoUrl: "",
    sources: [],
  };
  state.dirty = false;
  setMedia("");
  renderProject();
  notify("New project created. Choose a video and add a source.");
});
document
  .querySelectorAll(".close-dialog")
  .forEach((button) =>
    button.addEventListener("click", () => button.closest("dialog").close()),
  );
document.querySelectorAll("dialog").forEach((dialog) =>
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      )
        dialog.close();
    }
  }),
);
const reloadDialog = element("dialog");
reloadDialog.id = "reload-dialog";
const reloadTitle = element("h2", "", "Load the demo?");
const reloadText = element(
  "p",
  "form-note",
  "Export your current project first if you want to keep it. Loading the demo replaces this workspace.",
);
const reloadActions = element("div", "dialog-actions");
const cancel = element("button", "button secondary", "Cancel");
cancel.addEventListener("click", () => reloadDialog.close());
const reload = element("button", "button primary", "Load demo");
reload.addEventListener("click", () => {
  reloadDialog.close();
  loadDemo();
});
reloadActions.append(element("span"), cancel, reload);
reloadDialog.append(reloadTitle, reloadText, reloadActions);
document.body.append(reloadDialog);
function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = element("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function filename() {
  return (
    state.project.title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}._-]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100) || "sourcecut"
  );
}
// ZIP's stored method keeps each editable SVG separate without any dependencies.
const encoder = new TextEncoder();
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zipFiles(files) {
  const pieces = [],
    central = [];
  let offset = 0,
    centralSize = 0;
  const header = (size) => {
    const bytes = new Uint8Array(size);
    return [bytes, new DataView(bytes.buffer)];
  };
  for (const file of files) {
    const name = encoder.encode(file.name),
      data = encoder.encode(file.content),
      crc = crc32(data);
    const [local, v] = header(30);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x800, true);
    v.setUint16(12, 0x21, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, name.length, true);
    pieces.push(local, name, data);
    const [c, d] = header(46);
    d.setUint32(0, 0x02014b50, true);
    d.setUint16(4, 20, true);
    d.setUint16(6, 20, true);
    d.setUint16(8, 0x800, true);
    d.setUint16(14, 0x21, true);
    d.setUint32(16, crc, true);
    d.setUint32(20, data.length, true);
    d.setUint32(24, data.length, true);
    d.setUint16(28, name.length, true);
    d.setUint32(42, offset, true);
    central.push(c, name);
    centralSize += c.length + name.length;
    offset += local.length + name.length + data.length;
  }
  const [end, e] = header(22);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...pieces, ...central, end], { type: "application/zip" });
}
function exportProject(kind) {
  try {
    const project = normalizeProject(state.project),
      base = filename();
    if (kind === "json")
      download(
        JSON.stringify(project, null, 2) + "\n",
        base + ".json",
        "application/json",
      );
    else if (kind === "description")
      download(
        descriptionText(project),
        base + "-description.txt",
        "text/plain;charset=utf-8",
      );
    else if (kind === "page")
      download(
        sourcePageHtml(project),
        base + "-sources.html",
        "text/html;charset=utf-8",
      );
    else if (kind === "cards") {
      if (!project.sources.length) {
        notify("Add a source before exporting cards.", true);
        return;
      }
      const files = project.sources.map((source, index) => ({
        name: String(index + 1).padStart(2, "0") + "-" + source.id + ".svg",
        content: cardSvg(source, { language: "en" }),
      }));
      download(zipFiles(files), base + "-source-cards.zip", "application/zip");
    }
    notify("Export downloaded. Your project stays open.");
  } catch (error) {
    notify("Export failed: " + error.message, true);
  }
}
$("#export-project")?.addEventListener("click", () =>
  $("#export-dialog").showModal(),
);
document
  .querySelectorAll("[data-export]")
  .forEach((button) =>
    button.addEventListener("click", () =>
      exportProject(button.dataset.export),
    ),
  );
window.addEventListener("beforeunload", () => revokeLocal());
loadDemo();
