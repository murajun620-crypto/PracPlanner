import assert from "node:assert/strict";
import test from "node:test";
import { parseYouTubeUrl } from "../youtube.js";

const id = "Abc_1-DE234";
const watch = "https://www.youtube.com/watch?v=" + id;

test("official video, short, live and embed links share one canonical HTTPS URL", () => {
  const links = [
    watch, "https://m.youtube.com/watch?v=" + id, "http://youtube.com/watch?v=" + id,
    "https://youtu.be/" + id, "youtu.be/" + id, "https://www.youtube.com/shorts/" + id,
    "https://youtube.com/live/" + id + "/", "https://www.youtube.com/embed/" + id,
    "https://www.youtube-nocookie.com/embed/" + id, "https://youtube-nocookie.com/embed/" + id,
  ];
  for (const link of links) {
    assert.deepEqual(parseYouTubeUrl(link), { id, start: 0, url: watch });
  }
});

test("copied timestamps are converted to seconds and unrelated share parameters are discarded", () => {
  for (const [link, start] of [
    [watch + "&feature=shared&t=75", 75],
    ["https://youtu.be/" + id + "?si=example&t=75s", 75],
    ["https://youtube.com/shorts/" + id + "?t=1m15s", 75],
    ["https://www.youtube-nocookie.com/embed/" + id + "?start=75&autoplay=1", 75],
    [watch + "#t=1h3m5s", 3785], [watch + "&list=demo&t=5m", 300], [watch + "&t=0", 0],
  ]) {
    const parsed = parseYouTubeUrl(link);
    assert.deepEqual(parsed, { id, start, url: watch + (start ? "&t=" + start + "s" : "") });
    assert.deepEqual(parseYouTubeUrl(parsed.url), parsed);
  }
});

test("untrusted hosts, credentials, schemes, indirect URLs and account parameters are rejected", () => {
  for (const link of [
    "https://www.youtube.com.example.invalid/watch?v=" + id,
    "https://example.invalid/watch?v=" + id, "https://example.invalid/?url=" + encodeURIComponent(watch),
    "https://youtube.com/redirect?q=" + encodeURIComponent(watch),
    "https://youtube.com/attribution_link?u=" + encodeURIComponent("/watch?v=" + id),
    "https://youtube.com:8443/watch?v=" + id, "https://sample:secret@youtube.com/watch?v=" + id,
    "ftp://youtu.be/" + id, "javascript:alert(1)", "data:text/html,test", "//youtube.com/watch?v=" + id,
    watch + "&access_token=example", watch + "#id_token=example",
  ]) assert.equal(parseYouTubeUrl(link), null);
});

test("nonvideo links, invalid IDs and invalid timestamps cannot be saved as exercises", () => {
  for (const link of [
    null, undefined, {}, "", " ", id, "https://www.youtube.com/playlist?list=example",
    "https://youtu.be/" + id + "/extra", "https://youtube.com/embed/", "https://youtube-nocookie.com/watch?v=" + id,
    watch.slice(0, -1), watch + "x", watch.slice(0, -1) + "*", watch + "&v=abcdefghijk",
    watch + "&t=-5", watch + "&start=1.5", watch + "&t=soon", watch + "&t=999999999999999999",
  ]) assert.equal(parseYouTubeUrl(link), null);
});
