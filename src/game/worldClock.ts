export class WorldClock {
  delayMs = 120;
  private lastServer = 0;
  private lastLocal = 0;
  private jitter = 0;
  get jitterMs(){return this.jitter}
  private playback = 0;
  private lastFrame = 0;

  observe(serverTime: number, localNow = performance.now()): void {
    if (this.lastLocal > 0) {
      const localGap = localNow - this.lastLocal;
      const serverGap = Math.max(16, serverTime - this.lastServer);
      const err = Math.abs(localGap - serverGap);
      this.jitter = this.jitter * 0.82 + err * 0.18;
    }
    this.lastServer = serverTime;
    this.lastLocal = localNow;
    this.delayMs = Math.min(180, Math.max(100, 115 + this.jitter * 1.25));
  }

  renderTime(localNow = performance.now()): number {
    if (!this.lastServer) return localNow;
    const estimatedServer = this.lastServer + (localNow - this.lastLocal);
    return estimatedServer - this.delayMs;
  }

  // The raid shares one monotonic playback clock for allies, projectiles and monsters.
  raidTime(localNow = performance.now()): number {
    const target = this.renderTime(localNow);
    const elapsed = localNow - this.lastFrame;
    this.lastFrame = localNow;
    if (!this.playback || elapsed > 500 || Math.abs(target-this.playback)>500) {
      this.playback = target;
    } else {
      const error = target - (this.playback + elapsed);
      this.playback += elapsed * (1 + Math.max(-.12,Math.min(.12,error/300)));
    }
    return this.playback;
  }
}
