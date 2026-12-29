# youtubei.js-suprsonic

[youtubei.js](https://www.npmjs.com/package/youtubei.js), also on servers YouTube blocks.

```
InnertubeError: Video is login required
InnertubeError: Streaming data not available.
InnertubeError: The server responded with a non 2xx status code
InnertubeError: Request to https://www.youtube.com/youtubei/v1/get_transcript failed with status code 400
```

Your app works on your laptop and then says one of these on AWS, Google Cloud, Railway, Vercel, a VPS or a CI machine, because YouTube
turns away the addresses of cloud servers ("Sign in to confirm you're not a bot"). Change one line, and the rest of your code stays as it
is:

```diff
- import { Innertube } from "youtubei.js";
+ import { Innertube } from "youtubei.js-suprsonic";
```

```js
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { Innertube } from "youtubei.js-suprsonic";

const yt = await Innertube.create();
const stream = await yt.download("aqz-KE-bpKQ", { type: "video+audio", quality: "best", format: "mp4" });
Readable.fromWeb(stream).pipe(createWriteStream("video.mp4"));
```

YouTube is asked first, by youtubei.js itself, and what it gives your machine is free. A file or a transcript it refuses comes through
[Suprsonic's video download API](https://suprsonic.ai/apis/video-download?utm_source=youtubei.js&utm_medium=readme), in youtubei.js's own
classes. There are no cookies, no PO tokens and no proxy to look after.

## Install

```bash
npm install youtubei.js-suprsonic
export SUPRSONIC_API_KEY=omk_...
```

A key comes with 25 free credits, enough for 8 videos or 25 transcripts, and needs no card:
[get a key](https://suprsonic.ai/get-api-key?utm_source=youtubei.js&utm_medium=readme). You can also give it as
`Innertube.create({ suprsonic: { api_key: "omk_..." } })`.

## What arrives from a server

On 25 December 2026 we asked for eight public YouTube videos and their transcripts from eight of GitHub's cloud machines. A video counts
when the first 200 KB of its file are in. One of the eight has no transcript, so 56 could come:

| Package | Videos, of 64 | Transcripts, of 56 | What it said otherwise |
|---|---|---|---|
| `youtubei.js` 18.3, the best of five clients | 7, the same one each time | 0 | Video is login required |
| `youtubei.js-suprsonic` | 64 | 56 | |

[The measurement](https://github.com/founden-bot/youtubei.js-suprsonic/blob/main/tests/measure.mjs) is public and can be run again. On a
home connection YouTube is less strict, and what it gives you there stays free with this package too.

## What is the same

Everything youtubei.js exports, in version 16, 17 or 18: the one your project already has is used. These calls have Suprsonic behind them:

- `yt.download(id, options)` and `info.download(options)`, with `type`, `quality`, `itag` and `range`
- `yt.getStreamingData(id, options)`, whose `url` is an address you can hand on, and `format.decipher()`
- `yt.getBasicInfo(id)` and `yt.getInfo(id)`: for a refused video `chooseFormat()` and `streaming_data` hold the files you can have.
  Looking and choosing is free
- `info.getTranscript()`, with `languages` and `selectLanguage()`

Search, channels, playlists, comments and everything else are youtubei.js's own.

## What is different, for a video YouTube refused

- **One MP4 with picture and sound (H.264 and AAC), up to 1080p**, or more with `quality: "2160p"`, and the sound as M4A. When you ask for
  `type: "video"`, the file also has its sound. `codec` and `format` do not change that.
- **The first bytes take longer**, about 5 to 30 seconds, because the file is made first. An hour-long video can take a few minutes.
- `basic_info` has the title, channel and thumbnail. `playability_status` still says what YouTube said.
- `toDash()` and `getStreamingInfo()` need YouTube's own files.
- Live streams, private videos and videos that are gone give the error youtubei.js gives, and cost nothing.

## What it costs

| | |
|---|---|
| Anything YouTube gives your machine by itself | nothing |
| A video, whatever its length (up to 12 hours and 2 GB) | 3 credits |
| Its sound only (`type: "audio"`) | 2 credits |
| A transcript | 1 credit |
| The same file again within an hour, or one that does not arrive | nothing |

500 credits are $9 once, valid for 12 months: about 166 videos. Monthly plans bring a video to about $0.03
([prices](https://suprsonic.ai/plans?utm_source=youtubei.js&utm_medium=readme)).

## When something goes wrong

Errors are youtubei.js's `InnertubeError`. Their message is a sentence you can show, and `error.info.error_type` says which it is:

| `error.info.error_type` | |
|---|---|
| `NO_KEY` | No key in `SUPRSONIC_API_KEY` or in `create({ suprsonic: { api_key } })` |
| `NOT_DELIVERED` | The API's answer is in the message and in `error.info.status`. Out of credits, `error.info.payment_url` is where to buy more. Nothing was charged. |
| `NOT_READY` | The file was not ready after 20 minutes. Ask again: it is kept for you, and charged once. |
| `UNREACHABLE` | The API could not be reached |

On a platform with a short time limit, such as a serverless function, ask for the same video again after a timeout. The work goes on
meanwhile, and you are charged once.

## Good to know

- Only the id of a video YouTube refused is sent to Suprsonic, with your key.
- Download only what you have the right to. The sites' own terms apply to you.
- You come from ytdl-core, or want TikTok and Instagram too? [ytdl-core-suprsonic](https://www.npmjs.com/package/ytdl-core-suprsonic). You
  start yt-dlp from Node? [youtube-dl-exec-suprsonic](https://www.npmjs.com/package/youtube-dl-exec-suprsonic).
- Not affiliated with youtubei.js or YouTube. Made by [Suprsonic](https://suprsonic.ai/?utm_source=youtubei.js&utm_medium=readme);
  questions to support@suprsonic.ai or the [issues](https://github.com/founden-bot/youtubei.js-suprsonic/issues).

MIT license.

## Live Browser Tools, Agent Skills & Hugging Face Spaces

Try Suprsonic capabilities directly in your browser (25 free credits on signup, no card; failed calls cost $0; keyless x402 & Stripe MPP available from `$0.01-$0.18/call`):

- **Video & Audio:** [TikTok Downloader](https://suprsonic.ai/tiktok-video-downloader), [Facebook Downloader](https://suprsonic.ai/facebook-video-downloader), [Video Clipper](https://suprsonic.ai/video-clipper), [SRT/VTT Subtitle Generator](https://suprsonic.ai/subtitle-generator), [Video to Frames](https://suprsonic.ai/video-to-frames), [Audio Transcriber](https://suprsonic.ai/audio-transcriber), [Ad Breakdown](https://suprsonic.ai/ad-breakdown)
- **Web Data & Enrichment:** [Email Verifier](https://suprsonic.ai/email-verifier), [Work Email Finder](https://suprsonic.ai/email-finder), [Phone Validator](https://suprsonic.ai/phone-validator), [Google Maps Scraper](https://suprsonic.ai/google-maps-scraper), [Company Enrichment](https://suprsonic.ai/company-enrichment), [Website Screenshot](https://suprsonic.ai/website-screenshot)
- **Document AI & Media:** [Invoice OCR Parser](https://suprsonic.ai/invoice-parser), [Background Remover](https://suprsonic.ai/background-remover), [File Converter](https://suprsonic.ai/file-converter), [JSON Extractor](https://suprsonic.ai/json-extractor)
- **Ecosystem:** [14 Agent Skills](https://github.com/founden-bot/suprsonic-skills) | [20 Live Hugging Face Spaces](https://huggingface.co/suprsonic) | [n8n Verified Node & 9 Blueprints](https://github.com/founden-bot/n8n-suprsonic-workflows)
