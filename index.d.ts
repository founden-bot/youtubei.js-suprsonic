export * from "youtubei.js";
import { Innertube as Native, type Session, type Types } from "youtubei.js";

export interface SuprsonicSettings {
  /** Your key, when it is not in SUPRSONIC_API_KEY. */
  api_key?: string;
}

/** youtubei.js's client. A video or transcript YouTube refuses this machine comes through Suprsonic's API. */
export class Innertube extends Native {
  constructor(session: Session, suprsonic?: SuprsonicSettings);
  static create(config?: Types.InnerTubeConfig & { suprsonic?: SuprsonicSettings }): Promise<Innertube>;
}

export default Innertube;
