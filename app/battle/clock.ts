// How long a question has been in front of someone. It stands still for as long as anything holds
// it: while they look a word up, read about their enemy, or are somewhere else altogether.
export class Clock {
  private passed = 0;
  private since: number | null = null;
  private readonly holds = new Set<string>();

  restart() {
    this.passed = 0;
    this.since = this.holds.size > 0 ? null : performance.now();
  }

  hold(why: string, on: boolean) {
    this.passed = this.elapsed;
    if (on) this.holds.add(why);
    else this.holds.delete(why);
    this.since = this.holds.size > 0 ? null : performance.now();
  }

  // In milliseconds.
  get elapsed() {
    return this.passed + (this.since === null ? 0 : performance.now() - this.since);
  }
}
