export { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";
export { TriggerEngine, type AudioEngineEvent, type AlarmPattern } from "./engine";
export { detectAlarmPattern } from "./beeps";
export {
  startPipeline,
  type AudioTriggerEvent,
  type FrameCandidate,
  type Pipeline,
  type PipelineEvents,
  type PipelineOptions,
} from "./pipeline";
