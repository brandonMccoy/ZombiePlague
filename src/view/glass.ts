import { BEND, CORNER, inset } from './tube';

/** The front of the set, on top of everything: the lines of the tube, its darker rim, a faint reflection of the room, and the plastic frame. */
const GLASS = /* glsl */`
  precision highp float; uniform vec2 size, inset;
  ${BEND}
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec2 p = gl_FragCoord.xy / size * 2.0 - 1.0, q = bend(p, inset), half_ = size * 0.5;
    float r = size.y * ${CORNER}, d = length(max(abs(q) * half_ - half_ + r, 0.0)) - r;
    // At least three real pixels to a line, or the lines would beat against the screen's own.
    float lines = min(480.0, floor(size.y / 3.0));
    float gap = 0.5 - 0.5 * cos(6.28318 * (q.y * 0.5 + 0.5) * lines), stripe = 0.5 - 0.5 * cos(6.28318 * gl_FragCoord.x / 3.0);
    float dark = 1.0 - (1.0 - 0.34 * gap) * (1.0 - 0.09 * stripe);
    float rim = smoothstep(-0.13 * size.y, 0.0, d);
    dark = 1.0 - (1.0 - dark) * (1.0 - 0.45 * rim * rim);
    // A window somewhere behind the player, and light along the upper edge of the bulge.
    vec2 w = (q - vec2(-0.56, 0.6)) * mat2(0.97, -0.24, 0.24, 0.97) / vec2(0.3, 0.24);
    float shine = 0.085 * smoothstep(1.1, 0.55, length(w * w)) * (0.65 + 0.35 * w.y);
    shine += 0.03 * smoothstep(0.25, 1.0, q.y) * smoothstep(1.2, 0.1, abs(q.x)) + 0.09 * smoothstep(-0.016, -0.007, d / size.y) * smoothstep(0.0, -0.005, d / size.y) * smoothstep(-0.2, 1.0, q.y);
    vec4 glass = vec4(vec3(0.86, 0.95, 1.0) * shine, max(dark, shine));
    // The frame slopes in toward the glass, and catches light from above.
    float up = d / size.y, slope = smoothstep(0.0, 0.016, up);
    vec3 plastic = vec3(0.115, 0.108, 0.10) * (0.55 + 0.75 * slope) * (1.0 + 0.5 * p.y * (1.0 - slope)) + (hash(floor(gl_FragCoord.xy)) - 0.5) * 0.012;
    float cover = mix(0.72, 0.95, slope) * smoothstep(-0.002, 0.003, up);
    vec4 frame = vec4(plastic * cover, max(cover, 0.9 * smoothstep(0.004, 0.0, up)));
    gl_FragColor = mix(glass, frame, smoothstep(-1.0, 1.0, d));
  }`;

/** Drawn once for each size of the window, and then left alone, so it takes nothing from the game while it runs. */
export class Glass {
  private readonly canvas = document.createElement('canvas');
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;

  constructor() {
    this.canvas.id = 'glass';
    this.canvas.hidden = true;
    document.body.append(this.canvas);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.program = null; });
    this.canvas.addEventListener('webglcontextrestored', () => this.draw());
    addEventListener('resize', () => this.draw());
  }

  show(on: boolean): void { this.canvas.hidden = !on; this.draw(); }

  private draw(): void {
    if (this.canvas.hidden) return;
    const { canvas } = this, gl = this.gl ??= canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
    if (!gl || gl.isContextLost()) return;
    const w = Math.round(innerWidth * devicePixelRatio), h = Math.round(innerHeight * devicePixelRatio), s = inset(innerWidth, innerHeight);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const program = this.program ??= this.build(gl);
    gl.viewport(0, 0, w, h);
    gl.uniform2f(gl.getUniformLocation(program, 'size'), w, h);
    gl.uniform2f(gl.getUniformLocation(program, 'inset'), s.x, s.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private build(gl: WebGLRenderingContext): WebGLProgram {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, GLASS]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'at');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) console.error('The glass cannot be drawn', gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return program;
  }
}
