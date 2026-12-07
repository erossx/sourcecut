# SourceCut

**Give every cut a source.** Make an on-screen source card, a YouTube description, and an audience-facing source page from the same timestamp.

[Open the live demo](https://erossx.github.io/sourcecut/) · [View the demo’s sources](https://erossx.github.io/sourcecut/sources.html) · [Download the offline example](https://github.com/erossx/sourcecut/releases/latest/download/sourcecut-example.zip) · [한국어 사용 안내](사용%20안내.txt)

[![SourceCut editor with the Qwen4 demo](docs/preview.jpg)](https://erossx.github.io/sourcecut/)

The 24-second demo recreates three sourced moments from the LeesLab episode *What It Really Takes to Run Qwen4 Locally*. Select a timestamp to seek within the demo, or choose **Original** to visit its reference.

## Make a source map

1. Open SourceCut and load a local video. You can also import an existing SourceCut project.
2. Add a source. Give it an on-screen interval, its title and publisher, and an original URL. Add the displayed excerpt or a short summary. For a YouTube source, enter the original timestamp to share a link to that moment.
3. Export the source overlays, description, standalone sources page, and project JSON. Bring the overlays into your editor and place them at the same timestamps.

SourceCut runs in the browser. Your local video stays on your device. Save the JSON to reopen the project and select the video again. The source page includes original links and can link viewers back to a published video if its URL is set. Opening an original or a published video uses that provider's site.

## Run from source

Serve `docs/` with a static server and open the URL it prints. For example, with Python 3:

```sh
python3 -m http.server 8080 --directory docs
```

The app needs no installed packages. The optional CLI and tests use Node.js 22 or later.

```sh
npm test
node scripts/sourcecut.mjs validate docs/demo.json
node scripts/sourcecut.mjs export docs/demo.json sourcecut-export
```

The CLI exports transparent 1920×1080 SVG cards, YouTube description text, standalone HTML, and normalized JSON into a new folder. Use `--placement top` for an upper-right card and `--language ko` for Korean labels. Composite the overlays with your video editor to bake them into the video. A source timestamp in YouTube links is independent of the position in the edited video.

## Project format

A project has `version: 1`, a `title`, an optional public `videoUrl`, and a `sources` array. Each source has `id`, `title`, `publisher`, `url`, `quote`, `start`, and `end`. Optional `sourceStart` and `sourceEnd` describe the excerpt within the original. Time values in JSON are seconds. Use a unique lowercase id such as `model-card`. Find a complete example in [demo.json](docs/demo.json).

## License

The software and documentation are MIT-licensed. Linked source material remains with its original publishers.
