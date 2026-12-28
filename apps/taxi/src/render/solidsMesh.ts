import { Buffer, BufferUsage, Geometry, GlProgram, Mesh, Shader, State, type Container } from "pixi.js";
import type { P2 } from "../city/solids.ts";
import type { MeshData } from "../city/solids.ts";
import { TILE } from "../city/build.ts";

/** Height of the camera above the streets: the lower, the more the buildings lean. */
export const CAMERA_HEIGHT = 1050;

const VERTEX = /* glsl */ `
  in vec3 aPosition;
  in vec4 aColor;
  out vec4 vColor;
  uniform vec4 uCam;   // center x, y, zoom, unused
  uniform vec2 uView;  // half the view in pixels
  void main() {
    float z = aPosition.z;
    vec2 p = (aPosition.xy - uCam.xy) * (${CAMERA_HEIGHT}.0 / (${CAMERA_HEIGHT}.0 - z)) * uCam.z;
    gl_Position = vec4(p.x / uView.x, -p.y / uView.y, 0.8 - z * 0.004, 1.0);
    vColor = aColor;
  }`;
const FRAGMENT = /* glsl */ `
  in vec4 vColor;
  out vec4 finalColor;
  uniform float uAlpha;
  void main() { finalColor = vec4(vColor.rgb * uAlpha, uAlpha); }`;

export interface SolidsView {
  update(cam: { x: number; y: number; zoom: number }, w: number, h: number): void;
  destroy(): void;
}

/**
 * The city's solids and shadows, seen from a camera above the cab. Each map tile is one static
 * mesh on the graphics card with the depth buffer on: roofs cover what stands behind them, and the
 * shadows never darken a spot twice.
 */
export function createSolids(
  parentShadows: Container,
  parentSolids: Container,
  tiles: Map<string, MeshData>,
  shadows: P2[][],
): SolidsView {
  const program = GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: "city-solids" });
  const uniforms = () => ({
    uCam: { value: new Float32Array(4), type: "vec4<f32>" as const },
    uView: { value: new Float32Array(2), type: "vec2<f32>" as const },
    uAlpha: { value: 1, type: "f32" as const },
  });
  const solid = new Shader({ glProgram: program, resources: { city: uniforms() } });
  const shade = new Shader({ glProgram: program, resources: { city: uniforms() } });
  const state = () => {
    const s = State.for2d();
    s.depthTest = true;
    s.depthMask = true;
    s.culling = false;
    return s;
  };
  const make = (data: MeshData, shader: Shader) => {
    const geometry = new Geometry({
      attributes: {
        aPosition: { buffer: new Float32Array(data.positions), format: "float32x3" },
        aColor: {
          buffer: new Buffer({ data: new Uint8Array(data.colors), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }),
          format: "unorm8x4",
        },
      },
      indexBuffer: new Uint32Array(data.index),
    });
    return new Mesh({ geometry, shader: shader as never, state: state() }) as unknown as Mesh & Container;
  };

  const shadowTiles = new Map<string, MeshData>();
  for (const ring of shadows) {
    const k = `${Math.floor(ring[0]![0] / TILE)},${Math.floor(ring[0]![1] / TILE)}`;
    let m = shadowTiles.get(k);
    if (!m) shadowTiles.set(k, (m = { positions: [], colors: [], index: [] }));
    const i0 = m.positions.length / 3;
    for (const [x, y] of ring) {
      m.positions.push(x, y, -20);
      m.colors.push(58, 40, 72, 255);
    }
    for (let i = 1; i < ring.length - 1; i++) m.index.push(i0, i0 + i, i0 + i + 1);
  }

  const all: { x: number; y: number; mesh: Container }[] = [];
  const add = (tilesIn: Map<string, MeshData>, shader: Shader, parent: Container) => {
    for (const [k, data] of tilesIn) {
      const [x, y] = k.split(",").map(Number) as [number, number];
      const mesh = make(data, shader);
      parent.addChild(mesh);
      all.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, mesh });
    }
  };
  add(shadowTiles, shade, parentShadows);
  add(tiles, solid, parentSolids);
  shade.resources.city.uniforms.uAlpha = 0.2;

  return {
    update(cam, w, h) {
      for (const s of [solid, shade]) {
        const u = s.resources.city.uniforms as { uCam: Float32Array; uView: Float32Array };
        u.uCam.set([cam.x, cam.y, cam.zoom, 0]);
        u.uView.set([w / 2, h / 2]);
        s.resources.city.update();
      }
      const rx = w / 2 / cam.zoom + TILE / 2 + 330;
      const ry = h / 2 / cam.zoom + TILE / 2 + 330;
      for (const t of all) t.mesh.visible = Math.abs(t.x - cam.x) < rx && Math.abs(t.y - cam.y) < ry;
    },
    destroy() {
      for (const t of all) t.mesh.destroy();
      solid.destroy();
      shade.destroy();
    },
  };
}
