/**
 * "Not moving" for person-fallen: Nano judges one frame at a time, so a person is
 * still when the rule has matched on every check of that source for stillForSec.
 */
export class StillnessTracker {
  private runStart_ = new Map<string, number>();

  observe(sourceId: string, match: boolean, atMs: number): void {
    if (!match) this.runStart_.delete(sourceId);
    else if (!this.runStart_.has(sourceId)) this.runStart_.set(sourceId, atMs);
  }

  isStill(sourceId: string, atMs: number, stillForSec: number): boolean {
    const start = this.runStart_.get(sourceId);
    return start !== undefined && atMs - start >= stillForSec * 1000;
  }

  /** P79: when the source's current run of matches began; undefined without a run. */
  runStart(sourceId: string): number | undefined {
    return this.runStart_.get(sourceId);
  }

  reset(sourceId: string): void {
    this.runStart_.delete(sourceId);
  }
}
