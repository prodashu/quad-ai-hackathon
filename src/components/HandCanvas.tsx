"use client";

/**
 * The 3D hand: a green-screen clip keyed in a WebGL shader. The clip plays once off-screen
 * while ~65 frames are cached as textures; then the cursor's x position picks the pose.
 */
import { useEffect, useRef } from "react";

const VIDEO = "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261201_070502_bacae70d-69f5-465a-a251-724e51cef5d2.mp4";
const STILL =
  "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261201_070316_b451f241-844e-4014-9990-8d306472fdfd.png&w=900&q=90";
const W = 660;
const H = 880;
const CACHE_STEP = 0.068; // seconds of media time between cached frames
const FACE_ON = 0.36; // clip fraction where the device faces the viewer

const VS = `attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;
// Chroma key: alpha from green dominance, spill pulled toward max(r,b) so the sage device keeps its colour.
const FS = `precision mediump float; uniform sampler2D t; varying vec2 v;
void main(){
  vec4 c = texture2D(t, v);
  float m = max(c.r, c.b);
  float d = c.g - m;
  float a = 1. - smoothstep(.10, .38, d);
  vec3 col = c.rgb;
  col.g = mix(col.g, min(col.g, .96 * m), smoothstep(.05, .16, d));
  gl_FragColor = vec4(col * a, a);
}`;

/** Map cursor x (0..1) to a clip fraction: left edge = start, centre = face-on, right edge = end. */
export function poseFor(x: number): number {
  const o = Math.min(1, Math.max(0, 0.5 + (x - 0.5) * 1.12));
  return o <= 0.5 ? (o / 0.5) * FACE_ON : FACE_ON + ((o - 0.5) / 0.5) * (1 - FACE_ON);
}

export default function HandCanvas({ pointerX }: { pointerX: React.RefObject<number> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!canvas || !gl) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(0, 0, 0, 0);

    const makeTex = (src: TexImageSource) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return tex;
    };
    const draw = (tex: WebGLTexture) => {
      gl.viewport(0, 0, W, H);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    let alive = true;
    const frames: WebGLTexture[] = [];
    let ready = false;
    let raf = 0;
    const textures: WebGLTexture[] = [];

    const still = new Image();
    still.crossOrigin = "anonymous";
    still.onload = () => {
      if (!alive || ready) return;
      const t = makeTex(still);
      textures.push(t);
      draw(t);
    };
    still.src = STILL;
    if (reduced) {
      return () => {
        alive = false;
        textures.forEach((t) => gl.deleteTexture(t));
      };
    }

    // Cache frames from one muted off-screen playback.
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = VIDEO;
    let nextAt = 0;
    const grab = async () => {
      if (!alive || video.paused || video.ended) return;
      if (video.currentTime >= nextAt && video.readyState >= 2) {
        nextAt = video.currentTime + CACHE_STEP;
        const bmp = await createImageBitmap(video, { resizeWidth: 495, resizeHeight: 660, resizeQuality: "medium" });
        if (!alive) return bmp.close();
        frames.push(makeTex(bmp));
        bmp.close();
      }
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(grab);
      else requestAnimationFrame(grab);
    };
    video.onplay = () => grab();
    video.onended = () => {
      ready = frames.length > 4;
      video.removeAttribute("src");
      video.load();
    };
    const start = () => video.play().catch(() => {});
    video.play().catch(() => window.addEventListener("pointerdown", start, { once: true }));

    // Ease the pose toward the cursor (exponential follow, rate 9/s); draw only on frame change.
    let pose = FACE_ON;
    let last = performance.now();
    let shown = -1;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (ready) {
        pose += (poseFor(pointerX.current ?? 0.5) - pose) * (1 - Math.exp(-9 * dt));
        const i = Math.round(pose * (frames.length - 1));
        if (i !== shown) {
          shown = i;
          draw(frames[i]);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointerdown", start);
      video.pause();
      video.removeAttribute("src");
      frames.concat(textures).forEach((t) => gl.deleteTexture(t));
    };
  }, [pointerX]);

  return <canvas ref={canvasRef} width={W} height={H} role="img" aria-label="A hand holding the PauseLine guardian device" />;
}
