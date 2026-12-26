/**
 * youtubei.js, also on servers YouTube blocks.
 *
 * Everything youtubei.js exports is exported here, and its own code runs first. When YouTube refuses this machine a video
 * ("Sign in to confirm you're not a bot", "Streaming data not available", a file that answers 403, a transcript that answers
 * 400), the same video or transcript comes through Suprsonic's API (https://suprsonic.ai), in youtubei.js's own classes.
 *
 * The key is read from SUPRSONIC_API_KEY, or given as Innertube.create({ suprsonic: { api_key } }).
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Innertube as Native, Misc, Session, Utils, YT } from "youtubei.js";

export * from "youtubei.js";

const VERSION = "0.1.2";

function savedKey() {
  try {
    const root = (globalThis.process?.env?.XDG_CONFIG_HOME || "").trim() || join(homedir(), ".config");
    return readFileSync(join(root, "suprsonic", "key"), "utf8").trim();
  } catch {
    return "";
  }
}
const API = "https://suprsonic.ai/v1/video";
const KEY_PAGE = "https://suprsonic.ai/get-api-key?utm_source=youtubei.js&utm_medium=package";
const CREDITS = { mp4: 3, m4a: 2, transcript: 1 };
/** How long one call waits for a file to be made ("processing" meanwhile); a later call goes on with the same one. */
const LONGEST_WAIT = 20 * 60_000;

const { InnertubeError, MissingParamError } = Utils;
const failed = (message, info, cause) => Object.assign(new InnertubeError(message, info), cause ? { cause } : {});
const link = (id) => `https://www.youtube.com/watch?v=${id}`;

// The API

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const reason = (error) => {
  const said = String(error.detail || error.title || "it gave no reason").replace(/\s+/g, " ").trim();
  if (error.payment_url) return said.includes(error.payment_url) ? said : `${said} ${error.payment_url}`;
  if (error.status === 401 || error.status === 403) return `Suprsonic refused the API key: ${said}`;
  return `Suprsonic could not deliver it, so nothing was charged: ${said}`;
};

/** One answer of the API. A long video is asked for again until its file is ready: asking is free, and asking again for the
 * same file never starts or charges a second one. */
async function ask(path, body, settings, refusal, credits) {
  const key = String(settings.api_key || globalThis.process?.env?.SUPRSONIC_API_KEY || savedKey()).trim();
  const cause = refusal?.error;
  if (!key) {
    throw failed(
      `${refusal?.said || "YouTube refused this machine"}. Suprsonic can fetch it: run \`npx suprsonic-ai-sdk login\` or \`uvx suprsonic login\` (saves ~/.config/suprsonic/key) or set SUPRSONIC_API_KEY from ${KEY_PAGE} ` +
        `(25 free credits, ${credits} for this)`,
      { error_type: "NO_KEY" },
      cause,
    );
  }
  const until = Date.now() + LONGEST_WAIT;
  for (let failures = 0; ; ) {
    let answer;
    try {
      const response = await fetch(`${API}/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "User-Agent": `youtubei.js-suprsonic/${VERSION}`,
        },
        body: JSON.stringify(body),
      });
      answer = await response.json();
    } catch (error) {
      if (++failures > 3) throw failed("Suprsonic could not be reached", { error_type: "UNREACHABLE" }, error);
      await wait(2000 * failures);
      continue;
    }
    let pause;
    if (answer.success && answer.data?.status !== "processing") return answer.data;
    if (answer.success) {
      pause = answer.data.retry_after_seconds || 20;
      if (answer.data.job_id) body = { job_id: answer.data.job_id };
    } else if (answer.error?.status === 429) {
      pause = answer.error.retry_after_seconds || 60;
    } else {
      const { status, payment_url } = answer.error || {};
      throw failed(reason(answer.error || {}), { error_type: "NOT_DELIVERED", status, payment_url }, cause);
    }
    if (Date.now() + pause * 1000 > until) {
      throw failed("Suprsonic did not have the file ready in time. Ask for the same video again: it is kept for you, and charged once", {
        error_type: "NOT_READY",
      });
    }
    await wait(pause * 1000);
  }
}

// The files on offer, as youtubei.js lists them: H.264 and AAC in one MP4, and the sound as M4A

const HEIGHTS = [
  // height, width, with sound, picture alone, quality, bits a second
  [1080, 1920, 37, 137, "hd1080", 4_000_000],
  [720, 1280, 22, 136, "hd720", 2_000_000],
  [480, 854, 59, 135, "large", 1_000_000],
  [360, 640, 18, 134, "medium", 600_000],
];
const SOUND = 140;
/** YouTube's other numbers for a file of these heights, and for a sound: what code that names one means. */
const SAME = {
  1080: [37, 137, 248, 299, 303, 399],
  720: [22, 136, 247, 298, 302, 398],
  480: [59, 135, 244, 397],
  360: [18, 43, 134, 243, 396],
  best: [264, 271, 304, 308, 400, 266, 313, 305, 315, 401],
  sound: [139, 140, 141, 171, 249, 250, 251],
};

/** What the API is asked for when somebody wants such a file. */
function wanted({ itag, quality = "best", type = "video+audio" } = {}) {
  if (itag) {
    const name = Object.keys(SAME).find((as) => SAME[as].includes(Number(itag)));
    if (!name) throw failed("No matching formats found", { options: { itag } });
    return name === "sound" ? { format: "m4a" } : { format: "mp4", quality: name };
  }
  if (type === "audio") return { format: "m4a" };
  const height = parseInt(quality, 10);
  if (!height) return { format: "mp4", quality: "1080" };
  if (height > 1080) return { format: "mp4", quality: "best" };
  return { format: "mp4", quality: String((HEIGHTS.find(([one]) => one <= height) || HEIGHTS.at(-1))[0]) };
}

function offer(data, fetched) {
  const format = new Misc.Format({ lastModified: "0", approxDurationMs: "0", ...data });
  format.decipher = async () => (await fetched(wanted({ itag: format.itag }))).download_url;
  return format;
}

function offers(fetched) {
  const pictures = HEIGHTS.map(([height, width, whole, alone, quality, bitrate]) => {
    const picture = { width, height, quality, qualityLabel: `${height}p`, fps: 30, bitrate };
    return [
      offer({ ...picture, itag: whole, mimeType: 'video/mp4; codecs="avc1.640028, mp4a.40.2"', audioQuality: "AUDIO_QUALITY_MEDIUM", audioChannels: 2 }, fetched),
      offer({ ...picture, itag: alone, mimeType: 'video/mp4; codecs="avc1.640028"' }, fetched),
    ];
  });
  const sound = offer({ itag: SOUND, mimeType: 'audio/mp4; codecs="mp4a.40.2"', quality: "tiny", bitrate: 130_000, audioQuality: "AUDIO_QUALITY_MEDIUM", audioChannels: 2 }, fetched);
  return {
    expires: new Date(Date.now() + 3600_000),
    formats: pictures.map(([whole]) => whole),
    adaptive_formats: [...pictures.map(([, alone]) => alone), sound],
  };
}

// The bytes

/** The file as a stream, asked for again from where it stopped when the connection breaks. */
function streamOf(address, range) {
  const stop = new AbortController();
  async function* bytes() {
    let at = range?.start || 0;
    const last = range?.end;
    for (let breaks = 0, total; ; ) {
      try {
        const response = await fetch(address, { signal: stop.signal, headers: at || last !== undefined ? { Range: `bytes=${at}-${last ?? ""}` } : {} });
        if (!response.ok) throw failed(`The file answered ${response.status}`, { error_type: "FETCH_FAILED", response });
        const length = Number(response.headers.get("content-length"));
        total ??= length ? at + length : undefined;
        const reader = response.body.getReader();
        for (let part; !(part = await reader.read()).done; ) {
          at += part.value.length;
          breaks = 0;
          yield part.value;
        }
        if (total === undefined || at >= total) return;
        throw failed("The connection closed before the end of the file", { error_type: "FETCH_FAILED" });
      } catch (error) {
        if (stop.signal.aborted || ++breaks > 4) throw error;
        await wait(500 * breaks);
      }
    }
  }
  return poured(bytes(), () => stop.abort());
}

const poured = (parts, stop) =>
  new ReadableStream({
    async pull(controller) {
      const { done, value } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: stop,
  });

/** YouTube's own stream once its first bytes are there, so that a refusal is met here and not in the middle of a file. */
async function begun(stream) {
  const reader = stream.getReader();
  const first = await reader.read();
  if (first.done) throw failed("YouTube gave an empty file", { error_type: "FETCH_FAILED" });
  async function* parts() {
    yield first.value;
    for (let part; !(part = await reader.read()).done; ) yield part.value;
  }
  return poured(parts(), (why) => reader.cancel(why));
}

// A transcript in the class youtubei.js answers with

function transcriptOf(actions, data, again) {
  const clock = (seconds) => new Date(seconds * 1000).toISOString().slice(seconds < 3600 ? 14 : 11, 19).replace(/^0/, "");
  const { language, lines } = data.captions;
  const languages = [...new Set([language, ...(data.captions_languages || [])])];
  const info = new YT.TranscriptInfo(actions, {
    data: {
      actions: [{ updateEngagementPanelAction: { targetId: "engagement-panel-searchable-transcript", content: { transcriptRenderer: { content: { transcriptSearchPanelRenderer: {
        body: { transcriptSegmentListRenderer: { initialSegments: lines.filter((line) => line?.text).map((line) => ({ transcriptSegmentRenderer: {
          startMs: String(Math.round(line.start * 1000)),
          endMs: String(Math.round((line.end ?? line.start) * 1000)),
          snippet: { runs: [{ text: line.text }] },
          startTimeText: { simpleText: clock(line.start) },
        } })) } },
        footer: { transcriptFooterRenderer: { languageMenu: { sortFilterSubMenuRenderer: { subMenuItems: languages.map((title) => ({
          title,
          selected: title === language,
          continuation: { reloadContinuationData: { continuation: title } },
        })) } } } },
      } } } } } }],
    },
  });
  info.selectLanguage = async (title) => {
    if (!languages.includes(title)) throw new Error(`Language not found: ${title}`);
    return title === language ? info : again(title);
  };
  return info;
}

// The client

/** YouTube's title and channel of a public video, which it also tells a machine it gives no video to. */
async function told(id) {
  const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link(id))}`).catch(() => null);
  if (response && [400, 404].includes(response.status)) return { gone: true };
  const { title, author_name, author_url, thumbnail_url, thumbnail_width, thumbnail_height } = response?.ok ? await response.json().catch(() => ({})) : {};
  if (!title) return {};
  return {
    title,
    author: author_name,
    channel: { id: "", name: author_name, url: author_url },
    thumbnail: [{ url: thumbnail_url, width: thumbnail_width, height: thumbnail_height }],
  };
}

const playable = (streaming) => [...(streaming?.formats || []), ...(streaming?.adaptive_formats || [])].some((f) => f.url || f.cipher || f.signature_cipher);
const live = (info) => info.basic_info.is_live || info.basic_info.is_upcoming || info.basic_info.is_post_live_dvr;

export class Innertube extends Native {
  #settings;

  constructor(session, settings = {}) {
    super(session);
    this.#settings = settings;
  }

  static async create({ suprsonic, ...config } = {}) {
    return new this(await Session.create(config), suprsonic);
  }

  async getInfo(target, options) {
    return this.#behind(() => super.getInfo(target, options), typeof target === "string" ? target : target?.payload?.videoId);
  }

  async getBasicInfo(video_id, options) {
    return this.#behind(() => super.getBasicInfo(video_id, options), video_id);
  }

  async getStreamingData(video_id, options = {}) {
    const info = await this.getBasicInfo(video_id, options);
    if (!info.suprsonic.refused) {
      try {
        const format = info.chooseFormat(options);
        format.url = await format.decipher(this.session.player);
        const first = await fetch(format.url, { headers: { Range: "bytes=0-0" } });
        await first.body?.cancel();
        if (first.ok) return format;
        throw failed(`YouTube refused its file (${first.status})`, { error_type: "FETCH_FAILED" });
      } catch (error) {
        if (live(info)) throw error;
        info.suprsonic.refuse(error);
      }
    }
    const { format: kind, quality } = wanted(options);
    const { formats, adaptive_formats } = info.streaming_data;
    const itag = kind === "m4a" ? SOUND : (HEIGHTS.find(([height]) => String(height) === quality) || HEIGHTS[0])[2];
    const format = [...formats, ...adaptive_formats].find((one) => one.itag === itag);
    format.url = (await info.suprsonic.file({ format: kind, ...(quality ? { quality } : {}) })).download_url;
    return format;
  }

  /** youtubei.js's own answer, with Suprsonic behind the calls of it that YouTube refuses. */
  async #behind(own, id) {
    const settings = this.#settings;
    let info, refusal;
    try {
      info = await own();
    } catch (error) {
      if (error instanceof MissingParamError || !id) throw error;
      refusal = { said: error.message, error };
    }
    const status = info?.playability_status;
    if (info && !live(info) && !playable(info.streaming_data)) {
      refusal = { said: String(status?.reason || "YouTube gave this machine no files").replace(/\.$/, "") };
    }
    if (refusal) {
      const known = info?.basic_info.title ? {} : await told(id);
      if (known.gone) {
        if (info) return Object.defineProperty(info, "suprsonic", { value: { refuse(error) { throw error; } } });
        throw refusal.error;
      }
      info ??= new YT.VideoInfo([{ data: { videoDetails: { videoId: id }, playabilityStatus: { status: "LOGIN_REQUIRED", reason: refusal.said } } }], this.actions, "");
      for (const [name, value] of Object.entries({ id, ...known })) info.basic_info[name] ||= value;
    }

    const made = new Map();
    const file = (what) => {
      const name = JSON.stringify(what);
      if (!made.has(name)) {
        made.set(name, ask("download", { url: link(id), ...what }, settings, refusal, CREDITS[what.format]).catch((error) => {
          made.delete(name);
          throw error;
        }));
      }
      return made.get(name);
    };
    const hidden = {
      refused: false,
      file,
      refuse(error) {
        if (error) refusal = { said: error.message, error };
        hidden.refused = true;
        info.streaming_data = { ...info.streaming_data, ...offers(file) };
      },
    };
    Object.defineProperty(info, "suprsonic", { value: hidden });
    if (refusal) hidden.refuse();

    const download = info.download.bind(info);
    info.download = async (options = {}) => {
      if (!hidden.refused) {
        try {
          return await begun(await download(options));
        } catch (error) {
          if (live(info)) throw error;
          hidden.refuse(error);
        }
      }
      return streamOf((await file(wanted({ quality: "360p", ...options }))).download_url, options.range);
    };

    const transcript = info.getTranscript?.bind(info);
    const captions = async (language, refused) => {
      const data = await ask("info", { url: link(id), captions: language, caption_times: true }, settings, { said: refused?.message, error: refused }, CREDITS.transcript);
      if (!data.captions?.lines?.length) throw refused || failed("Video likely has no transcript.");
      return transcriptOf(this.actions, data, captions);
    };
    if (transcript) info.getTranscript = () => transcript().catch((error) => captions("original", error));
    return info;
  }
}

export default Innertube;
