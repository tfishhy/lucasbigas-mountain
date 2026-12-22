/** Frame pacing statistics, real GPU time through timer queries, and the adaptive resolution controller. */
export class PerformanceManager {
  fps = 60; frameMs = 16.7; gpuMs: number | null = null; scale = 1; adaptive = true; /** -1: still slow at the lowest resolution, 1: a lot of room at full resolution */ wants = 0; private room = 0;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null; private pending: WebGLQuery[] = []; private pool: WebGLQuery[] = []; private active: WebGLQuery | null = null; private hold = 0; private slow = 0;
  constructor(private gl: WebGL2RenderingContext, private targetMs = 15.2) { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); }
  /** after a change of quality: measure afresh */
  restart() { this.scale = 1; this.wants = 0; this.room = 0; this.slow = 0; this.hold = 90; this.gpuMs = null; this.frameMs = 16.7; }
  begin() { if (!this.ext || this.active || this.pending.length > 5) return; this.active = this.pool.pop() ?? this.gl.createQuery(); if (this.active) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.active); }
  end() { if (this.ext && this.active) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.active); this.active = null; } }
  frame(dtMs: number) {
    if (dtMs < 400) { this.frameMs += (dtMs - this.frameMs) * .06; this.fps = 1000 / this.frameMs; }
    const gl = this.gl; while (this.ext && this.pending.length && gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.pending.shift()!; if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { const m = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs === null ? m : this.gpuMs + (m - this.gpuMs) * .08; } this.pool.push(q); }
    if (!this.adaptive) { this.scale = 1; return; }
    /* without a GPU timer only the frame rate is known, and a 60 Hz screen never goes below 16.7 ms */
    const m = this.gpuMs ?? (this.frameMs < 17.6 ? this.targetMs * .7 : this.frameMs < 19.5 ? this.targetMs : this.frameMs); this.room = this.scale === 1 && m < this.targetMs * (this.gpuMs === null ? .75 : .42) ? this.room + 1 : 0; this.wants = this.room > 360 ? 1 : 0; if (this.hold > 0) { this.hold--; return; }
    if (m > this.targetMs * 1.25 && this.scale <= .62) { if (++this.slow > 45) { this.wants = -1; this.slow = 0; } return; }
    if (m > this.targetMs * 1.06 && this.scale > .62) { if (++this.slow > 12) { this.scale = Math.max(.62, this.scale - Math.min(.12, (m / this.targetMs - 1) * .4 + .02)); this.hold = 40; this.slow = 0; } }
    else if (m < this.targetMs * .8 && this.scale < 1) { this.scale = Math.min(1, this.scale + .03); this.hold = 70; this.slow = 0; } else this.slow = 0;
  }
}
