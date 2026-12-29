// youtubei.js's calls with a YouTube that refuses, and an API that answers. Nothing here leaves the machine.

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import * as original from "youtubei.js";
import Default, * as ours from "../index.js";

const { Innertube } = ours;
const ID = "jNQXAC9IVRw";
const FILE = "https://files.example/video.mp4?X-Amz-Signature=1";
const BYTES = Buffer.from("0123456789".repeat(20));
const REFUSED = { playabilityStatus: { status: "LOGIN_REQUIRED", reason: "Sign in to confirm you’re not a bot" } };
const OPEN = {
  playabilityStatus: { status: "OK" },
  videoDetails: { videoId: ID, title: "Me at the zoo", lengthSeconds: "19", viewCount: "1", author: "jawed", channelId: "UC1", thumbnail: { thumbnails: [] } },
  streamingData: { expiresInSeconds: "100", formats: [{ itag: 18, url: "https://youtube.example/file?itag=18", mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"', bitrate: 1, width: 320, height: 240, qualityLabel: "360p", audioQuality: "AUDIO_QUALITY_LOW", lastModified: "0", approxDurationMs: "19000", contentLength: "200" }], adaptiveFormats: [] },
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let asked, youtube, api, youtubeFile, gone, breaks;
beforeEach(() => {
  asked = [];
  youtube = REFUSED;
  api = (path) => (path === "download" ? { success: true, credits_used: 3, data: { download_url: FILE, title: "Me at the zoo", quality: "360p" } } : {
    success: true, credits_used: 1, data: { captions: { language: "en", lines: [{ start: 1.2, end: 3.36, text: "All right, so here we are" }, { start: 5.3, end: 7.9, text: "in front of the elephants" }] }, captions_languages: ["en", "nl"] } });
  youtubeFile = () => new Response(null, { status: 403 });
  gone = false;
  breaks = 0;
  process.env.SUPRSONIC_API_KEY = "omk_test";
});

globalThis.fetch = async (address, init = {}) => {
  const url = String(address?.url || address);
  if (url.startsWith("https://suprsonic.ai/v1/video/")) {
    const path = url.split("/").pop();
    asked.push({ path, ...JSON.parse(init.body) });
    assert.match(init.headers["User-Agent"], /^youtubei\.js-suprsonic\//);
    return json(api(path, JSON.parse(init.body)));
  }
  if (url.includes("/oembed")) return gone ? new Response("Not Found", { status: 404 }) : json({ title: "Me at the zoo", author_name: "jawed", author_url: "https://www.youtube.com/@jawed", thumbnail_url: "https://i.ytimg.com/vi/1.jpg" });
  if (url === FILE) {
    const [, from, to] = /bytes=(\d+)-(\d*)/.exec(init.headers?.Range || "bytes=0-");
    const part = BYTES.subarray(Number(from), to ? Number(to) + 1 : undefined);
    if (breaks-- > 0) {
      return new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(part.subarray(0, 50))); setTimeout(() => c.error(new Error("reset")), 5); } }), { status: 200, headers: { "content-length": String(part.length) } });
    }
    return new Response(part, { status: 206, headers: { "content-length": String(part.length) } });
  }
  if (url.startsWith("https://youtube.example/file")) return youtubeFile(url);
  throw new Error(`not expected: ${url}`);
};

const client = (config = {}) =>
  Innertube.create({
    generate_session_locally: true,
    retrieve_player: false,
    fetch: async (input) => {
      const url = String(input?.url || input);
      if (url.includes("youtube.example")) return youtubeFile(url);
      if (url.includes("/player")) return typeof youtube === "number" ? json({ error: { code: youtube } }, youtube) : json(youtube);
      if (url.includes("/get_transcript")) return json({ error: { code: 400 } }, 400);
      return json({ contents: { twoColumnWatchNextResults: { results: { results: { contents: [] } } } }, engagementPanels: [{ engagementPanelSectionListRenderer: { panelIdentifier: "engagement-panel-searchable-transcript", targetId: "engagement-panel-searchable-transcript", content: { continuationItemRenderer: { trigger: "CONTINUATION_TRIGGER_ON_ITEM_SHOWN", continuationEndpoint: { getTranscriptEndpoint: { params: "x" } } } } } }] });
    },
    ...config,
  });
const read = async (stream) => Buffer.concat(await Array.fromAsync(stream));

test("a refused video comes with the call youtubei.js's guide shows", async () => {
  const yt = await client();
  const stream = await yt.download(ID, { type: "video+audio", quality: "best", format: "mp4" });
  assert.ok(stream instanceof ReadableStream);
  assert.deepEqual(await read(stream), BYTES);
  assert.deepEqual(asked, [{ path: "download", url: `https://www.youtube.com/watch?v=${ID}`, format: "mp4", quality: "1080" }]);
});

test("a refused video still has its title, and formats to choose from; choosing one is free", async () => {
  const info = await (await client()).getBasicInfo(ID);
  assert.equal(info.basic_info.title, "Me at the zoo");
  assert.equal(info.basic_info.author, "jawed");
  assert.equal(info.playability_status.status, "LOGIN_REQUIRED");
  const format = info.chooseFormat({ type: "video+audio", quality: "720p" });
  assert.equal(format.itag, 22);
  assert.equal(info.chooseFormat({ type: "audio", quality: "best" }).itag, 140);
  assert.equal(asked.length, 0);
  assert.equal(await format.decipher(info.actions.session.player), FILE);
  assert.equal(asked[0].quality, "720");
});

test("getStreamingData gives an address, for sound too", async () => {
  const yt = await client();
  assert.equal((await yt.getStreamingData(ID, { type: "audio", quality: "best", format: "mp4" })).url, FILE);
  assert.equal((await yt.getStreamingData(ID, { itag: 248 })).url, FILE);
  assert.deepEqual(asked.map(({ format, quality }) => [format, quality]), [["m4a", undefined], ["mp4", "1080"]]);
  await assert.rejects(yt.getStreamingData(ID, { itag: 9999 }), /No matching formats found/);
});

test("what YouTube gives this machine by itself costs nothing", async () => {
  youtube = OPEN;
  youtubeFile = () => new Response(new Uint8Array(BYTES), { status: 200 });
  const yt = await client();
  assert.deepEqual(await read(await yt.download(ID)), BYTES);
  assert.match((await yt.getStreamingData(ID, { quality: "360p" })).url, /^https:\/\/youtube\.example/);
  assert.equal(asked.length, 0);
});

test("a video YouTube lets be read and whose file it then refuses comes too", async () => {
  youtube = OPEN;
  const yt = await client();
  assert.deepEqual(await read(await yt.download(ID)), BYTES);
  assert.equal((await yt.getStreamingData(ID, { quality: "360p" })).url, FILE);
  assert.deepEqual(asked.map((a) => a.quality), ["360", "360"]);
});

test("a YouTube that does not answer at all is a refusal", async () => {
  youtube = 400;
  assert.deepEqual(await read(await (await client()).download(ID)), BYTES);
});

test("a broken connection goes on where it stopped, and a range is a range", async () => {
  breaks = 2;
  const yt = await client();
  assert.deepEqual(await read(await yt.download(ID)), BYTES);
  assert.deepEqual(await read(await yt.download(ID, { range: { start: 10, end: 19 } })), BYTES.subarray(10, 20));
});

test("a transcript that answers 400 comes in the same class, in every language it has", async () => {
  youtube = OPEN;
  const info = await (await client()).getInfo(ID);
  const transcript = await info.getTranscript();
  const segments = transcript.transcript.content.body.initial_segments;
  assert.deepEqual(segments.map((s) => [s.snippet.text, s.start_ms, s.end_ms, s.start_time_text.text]), [["All right, so here we are", "1200", "3360", "0:01"], ["in front of the elephants", "5300", "7900", "0:05"]]);
  assert.deepEqual(transcript.languages, ["en", "nl"]);
  assert.equal(transcript.selectedLanguage, "en");
  await transcript.selectLanguage("nl");
  assert.deepEqual(asked.map((a) => [a.path, a.captions, a.caption_times]), [["info", "original", true], ["info", "nl", true]]);
  await assert.rejects(transcript.selectLanguage("xx"), /Language not found: xx/);
});

test("a video that is gone gives youtubei.js's own error, and nothing is asked", async () => {
  gone = true;
  youtube = { playabilityStatus: { status: "ERROR", reason: "Video unavailable" } };
  await assert.rejects((await client()).getBasicInfo(ID), /This video is unavailable/);
  youtube = REFUSED;
  await assert.rejects((await client()).download(ID), /login required/);
  await assert.rejects((await client()).getStreamingData(ID));
  assert.equal(asked.length, 0);
});

test("a live broadcast is left to youtubei.js", async () => {
  youtube = { ...OPEN, videoDetails: { ...OPEN.videoDetails, isLive: true } };
  await assert.rejects((await client()).download(ID), /live/);
  assert.equal(asked.length, 0);
});

test("without a key the error says what YouTube said and where a key is", async () => {
  delete process.env.SUPRSONIC_API_KEY;
  await assert.rejects((await client()).download(ID), (error) => error.info.error_type === "NO_KEY" && /not a bot\. Suprsonic can fetch it: .*login.*SUPRSONIC_API_KEY .*get-api-key/.test(error.message));
  const yt = await client({ suprsonic: { api_key: "omk_given" } });
  assert.deepEqual(await read(await yt.download(ID)), BYTES);
});

test("no credits left: the error has the page to buy them", async () => {
  api = () => ({ success: false, error: { status: 402, detail: "Not enough credits.", payment_url: "https://suprsonic.ai/buy" } });
  await assert.rejects((await client()).download(ID), (error) => error.info.payment_url === "https://suprsonic.ai/buy" && /Not enough credits\. https:\/\/suprsonic\.ai\/buy/.test(error.message));
});

test("everything youtubei.js exports is here", () => {
  for (const name of Object.keys(original)) assert.ok(name in ours, name);
  assert.equal(Default, Innertube);
  assert.ok(Innertube.prototype instanceof original.Innertube);
});
