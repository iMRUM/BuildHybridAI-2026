import type { Firestore } from "firebase/firestore";
import type { Source, SourceKind } from "../rules/model";
import { deleteSource, listSources, saveSource } from "../rules/sourcesRepo";
import { UnavailableSource } from "./base";
import { loadBindings, removeBinding, saveBinding } from "./bindings";
import { createFileSource, setFileSourceInput } from "./file";
import { createLocalSource } from "./local";
import { createRtspSource } from "./rtsp";
import { classifyStreamUrl, probeDirect } from "./streamUrl";
import type { LiveSource, LiveSourceFactory, SourceBinding } from "./types";
import { deleteSignaling } from "./webrtc/firestoreSignaling";

export type SourcesRepo = {
  list(): Promise<Source[]>;
  save(s: Omit<Source, "id"> & { id?: string }): Promise<string>;
  /** `kind` of the removed source when known: a webrtc source's signaling docs are removed too. */
  remove(id: string, kind?: SourceKind): Promise<void>;
};

export function firestoreSourcesRepo(db: Firestore, hid: string): SourcesRepo {
  return {
    list: () => listSources(db, hid),
    save: (s) => saveSource(db, hid, s),
    async remove(id, kind) {
      await deleteSource(db, hid, id);
      // After the source, so a phone still running cannot recreate its session (the rules need a
      // webrtc parent); it then shows "This camera was removed on the hub". Best effort.
      if (kind === "webrtc") await deleteSignaling(db, hid, id).catch(() => {});
    },
  };
}

const DEFAULT_FACTORIES: Partial<Record<SourceKind, LiveSourceFactory>> = {
  local: (doc, b) => createLocalSource(doc, b),
  file: createFileSource,
  rtsp: (doc, b) => createRtspSource(doc, b),
};

/** Source docs (shared, Firestore) + this hub's bindings (localStorage) → live sources. */
export class SourceManager {
  private readonly factories: Partial<Record<SourceKind, LiveSourceFactory>>;
  private readonly storage: Storage | undefined;
  private readonly probe: (url: string) => Promise<boolean>;
  private sources: LiveSource[] = [];

  constructor(
    private readonly repo: SourcesRepo,
    opts: {
      storage?: Storage;
      factories?: Partial<Record<SourceKind, LiveSourceFactory>>;
      /** Can Chrome play this URL directly? (P71; tests pass a fake.) */
      probe?: (url: string) => Promise<boolean>;
    } = {},
  ) {
    this.storage = opts.storage;
    this.probe = opts.probe ?? ((url) => probeDirect(url));
    this.factories = { ...DEFAULT_FACTORIES, ...opts.factories };
  }

  /** P11/P17 plug their kinds in here. */
  registerKind(kind: SourceKind, factory: LiveSourceFactory): void {
    this.factories[kind] = factory;
  }

  private build(doc: Source, binding: SourceBinding | undefined): LiveSource {
    const f = this.factories[doc.kind];
    return f ? f(doc, binding) : new UnavailableSource(doc, `${doc.kind} sources are not supported yet`);
  }

  async load(): Promise<LiveSource[]> {
    const docs = await this.repo.list();
    const bindings = loadBindings(this.storage);
    this.sources.forEach((s) => s.stop());
    this.sources = docs.map((d) => this.build(d, bindings[d.id]));
    return this.sources;
  }

  list(): LiveSource[] {
    return [...this.sources];
  }

  private async add(fields: Omit<Source, "id">, binding: SourceBinding): Promise<LiveSource> {
    const id = await this.repo.save(fields);
    saveBinding(id, binding, this.storage);
    const s = this.build({ id, ...fields }, binding);
    this.sources.push(s);
    return s;
  }

  async addLocal(input: { name: string; room: string; videoDeviceId?: string; audioDeviceId?: string }): Promise<LiveSource> {
    const { name, room, videoDeviceId, audioDeviceId } = input;
    if (!videoDeviceId && !audioDeviceId) throw new Error("pick a camera or a mic");
    const modalities: ("video" | "audio")[] = [];
    if (videoDeviceId) modalities.push("video");
    if (audioDeviceId) modalities.push("audio");
    const binding: SourceBinding = {};
    if (videoDeviceId) binding.videoDeviceId = videoDeviceId;
    if (audioDeviceId) binding.audioDeviceId = audioDeviceId;
    return this.add({ name, room, kind: "local", modalities }, binding);
  }

  async addFile(input: { name: string; room: string; file?: File; url?: string }): Promise<LiveSource> {
    const { name, room, file, url } = input;
    if (!file && !url) throw new Error("pick a video file or give a URL");
    const fields: Omit<Source, "id"> = { name, room, kind: "file", modalities: ["video", "audio"] };
    const id = await this.repo.save(fields);
    if (file) setFileSourceInput(id, file);
    const binding: SourceBinding = url ? { fileUrl: url } : { fileName: file!.name };
    saveBinding(id, binding, this.storage);
    const s = this.build({ id, ...fields }, binding);
    this.sources.push(s);
    return s;
  }

  /** A phone camera: it pairs by QR and streams over WebRTC, so this hub keeps no binding for it. */
  async addWebRtc(input: { name: string; room: string }): Promise<LiveSource> {
    const { name, room } = input;
    return this.add({ name, room, kind: "webrtc", modalities: ["video", "audio"] }, {});
  }

  /** An RTSP camera relayed by go2rtc. Address and stream stay on this hub, never in Firestore. */
  async addRtsp(input: { name: string; room: string; go2rtcUrl: string; stream: string; audio: boolean }): Promise<LiveSource> {
    const go2rtcUrl = input.go2rtcUrl.trim();
    const stream = input.stream.trim();
    if (!go2rtcUrl || !stream) throw new Error("give the go2rtc address and stream name");
    const modalities: ("video" | "audio")[] = input.audio ? ["video", "audio"] : ["video"];
    return this.add({ name: input.name, room: input.room, kind: "rtsp", modalities }, { go2rtcUrl, go2rtcStream: stream });
  }

  /**
   * Any stream URL (P71). Played straight in Chrome when it can (a `file` source), otherwise relayed
   * by the local go2rtc (an `rtsp` source). Either way the URL stays on this hub, never in Firestore.
   */
  async addStream(input: { name: string; room: string; url: string; audio: boolean; go2rtcUrl: string }): Promise<LiveSource> {
    const url = input.url.trim();
    const route = classifyStreamUrl(url);
    const modalities: ("video" | "audio")[] = input.audio ? ["video", "audio"] : ["video"];
    const fields = { name: input.name, room: input.room, modalities };
    if (route === "direct-candidate" && (await this.probe(url))) return this.add({ ...fields, kind: "file" }, { fileUrl: url });
    const go2rtcUrl = input.go2rtcUrl.trim();
    if (!go2rtcUrl) throw new Error("give the go2rtc address");
    return this.add({ ...fields, kind: "rtsp" }, { go2rtcUrl, streamUrl: url });
  }

  /** Re-supply the file for a picked-file source after a reload. */
  provideFile(id: string, file: File): LiveSource | null {
    const i = this.sources.findIndex((s) => s.id === id);
    if (i < 0) return null;
    const old = this.sources[i];
    setFileSourceInput(id, file);
    const doc: Source = { id, name: old.name, room: old.room, kind: old.kind, modalities: old.modalities };
    old.stop();
    this.sources[i] = this.build(doc, loadBindings(this.storage)[id]);
    return this.sources[i];
  }

  async remove(id: string): Promise<void> {
    const s = this.sources.find((x) => x.id === id);
    s?.stop();
    await this.repo.remove(id, s?.kind);
    removeBinding(id, this.storage);
    this.sources = this.sources.filter((x) => x.id !== id);
  }
}
