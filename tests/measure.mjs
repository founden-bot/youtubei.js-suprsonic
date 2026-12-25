// What youtubei.js and this package bring home from this machine: the first 200 KB of eight public videos, and their transcripts.
// Run by hand on cloud servers (.github/workflows/measure.yml).
import { appendFileSync } from "node:fs";
import * as original from "youtubei.js";
import * as ours from "../index.js";

const VIDEOS = ["jNQXAC9IVRw", "aqz-KE-bpKQ", "dQw4w9WgXcQ", "k5Z7sFwFF7Q", "UF8uR6Z6KLc", "arj7oStGLkU", "YE7VzlLtp-4", "LXb3EKWsInQ"];
// youtubei.js's guide asks for a JavaScript runner of one's own, which reads the addresses of the files.
original.Platform.shim.eval = async (data) => new Function(data.output)();

const begins = async (stream) => {
  let bytes = 0;
  for await (const chunk of stream) if ((bytes += chunk.length) >= 200_000) break;
  if (!bytes) throw new Error("an empty file");
};
const one = (yt, id, options) => yt.download(id, { type: "video+audio", quality: "best", format: "mp4", ...options }).then(begins);
/** Picture and sound in one file, or where a video has none, its picture alone: as each of five of YouTube's apps, until one is let in. */
const anyClient = async (yt, id) => {
  let refused;
  for (const client of [undefined, "ANDROID_VR", "IOS", "TV", "MWEB"]) {
    for (const type of ["video+audio", "video"]) {
      try {
        return await one(yt, id, { type, format: type === "video" ? "any" : "mp4", ...(client ? { client } : {}) });
      } catch (error) {
        refused ??= error;
      }
    }
  }
  throw refused;
};
const words = async (yt, id) => {
  const { transcript } = await (await yt.getInfo(id)).getTranscript();
  if (!transcript.content.body.initial_segments.length) throw new Error("no lines");
};

// With a key this package is measured, one video after the other as one customer asks; without one, youtubei.js alone.
const WAYS = process.env.SUPRSONIC_API_KEY
  ? { "youtubei.js-suprsonic, a file": [ours, one], "youtubei.js-suprsonic, a transcript": [ours, words] }
  : { "youtubei.js, a file": [original, anyClient], "youtubei.js, a transcript": [original, words] };
const soon = (promise) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error("no answer in 2 minutes")), 120_000).unref())]);
process.on("uncaughtException", (e) => console.log("uncaught:", String(e.message).slice(0, 200)));
process.on("unhandledRejection", (e) => console.log("unhandled:", String(e?.message).slice(0, 200)));
original.Log.setLevel(original.Log.Level.NONE);
const rows = [];
for (const [name, [{ Innertube }, get]] of Object.entries(WAYS)) {
  const yt = await Innertube.create();
  const ask = (id) => soon(get(yt, id)).then(() => "arrived", (e) => String(e?.message || e).replace(/\s+/g, " ").slice(0, 160));
  const answers = [];
  if (Innertube === ours.Innertube) for (const id of VIDEOS) answers.push(await ask(id));
  else answers.push(...(await Promise.all(VIDEOS.map(ask))));
  const arrived = answers.filter((a) => a === "arrived").length;
  console.log(`${arrived} of ${VIDEOS.length}  ${name}  ${JSON.stringify(answers)}`);
  rows.push(`| ${name} | ${arrived} |`);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `| | Arrived, of ${VIDEOS.length} |\n|---|---|\n${rows.join("\n")}\n`);
process.exit(0);
