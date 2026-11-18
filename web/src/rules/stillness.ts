/**
 * "Not moving" for person-fallen: Nano judges one frame at a time, so a person is
 * still when the rule has matched on every check of that source for stillForSec.
 */
export class StillnessTracker {
  private runStart = new Map<string, number>();

  observe(sourceId: string, match: boolean, atMs: number): void {
    if (!match) this.runStart.delete(sourceId);
    else if (!this.runStart.has(sourceId)) this.runStart.set(sourceId, atMs);
  }

  isStill(sourceId: string, atMs: number, stillForSec: number): boolean {
    const start = this.runStart.get(sourceId);
    return start !== undefined && atMs - start >= stillForSec * 1000;
  }

  reset(sourceId: string): void {
    this.runStart.delete(sourceId);
  }
}
