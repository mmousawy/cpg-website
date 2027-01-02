import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Mesh,
  type Material,
  type Object3D,
  ShaderMaterial,
} from 'three';

const RIM_VERTEX = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vView = -mvPosition.xyz;
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const RIM_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  float rim = pow(1.0 - abs(dot(n, v)), 2.4);
  float glow = smoothstep(0.12, 0.78, rim);
  gl_FragColor = vec4(uColor, glow * uOpacity);
}
`;

const BENCH_HIGHLIGHT_GLOW = new Color('#7dd3fc');
const BENCH_HIGHLIGHT_RIM = new Color('#bae6fd');
const RIM_OPACITY_MAX = 0.16;
const EMISSIVE_BOOST = 0.035;

export const OUTLINE_CHILD_KEY = 'thinLensBenchOutline';

function createRimMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uColor: { value: BENCH_HIGHLIGHT_RIM.clone() },
      uOpacity: { value: 0 },
    },
    vertexShader: RIM_VERTEX,
    fragmentShader: RIM_FRAGMENT,
    side: DoubleSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  });
}

type EmissiveSnapshot = {
  hex: number;
  intensity: number;
};

function emissiveSnapshot(mat: Material): EmissiveSnapshot | null {
  if (!('emissive' in mat) || !('emissiveIntensity' in mat)) return null;
  const m = mat as Material & {
    emissive: Color;
    emissiveIntensity: number;
  };
  return {
    hex: m.emissive.getHex(),
    intensity: m.emissiveIntensity,
  };
}

function applyEmissive(mat: Material, amount: number) {
  const snap = emissiveSnapshot(mat);
  if (!snap) return;
  const m = mat as Material & {
    emissive: Color;
    emissiveIntensity: number;
    userData: Record<string, unknown>;
  };
  const store = m.userData as {
    benchEmissive?: EmissiveSnapshot;
  };
  if (!store.benchEmissive) {
    store.benchEmissive = snap;
  }
  const base = store.benchEmissive;
  if (amount <= 0.001) {
    m.emissive.setHex(base.hex);
    m.emissiveIntensity = base.intensity;
    return;
  }
  m.emissive.setHex(base.hex).lerp(BENCH_HIGHLIGHT_GLOW, amount * 0.38);
  m.emissiveIntensity = base.intensity + EMISSIVE_BOOST * amount;
}

function findRimChild(mesh: Mesh): Mesh | undefined {
  for (const child of mesh.children) {
    if (child.userData?.[OUTLINE_CHILD_KEY] && (child as Mesh).isMesh) {
      return child as Mesh;
    }
  }
  return undefined;
}

function meshSkipsHighlight(mesh: Mesh): boolean {
  if (mesh.userData?.[OUTLINE_CHILD_KEY]) return true;
  if (mesh.userData?.skipFocusPick) return true;
  if (!mesh.visible) return true;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return materials.some((mat) => {
    if (!mat) return false;
    return 'transparent' in mat
      && Boolean((mat as { transparent?: boolean }).transparent)
      && 'opacity' in mat
      && (mat as { opacity?: number }).opacity !== undefined
      && (mat as { opacity: number }).opacity < 0.55;
  });
}

function syncMeshRim(mesh: Mesh, amount: number) {
  if (meshSkipsHighlight(mesh)) return;
  let rim = findRimChild(mesh);
  if (amount > 0.001) {
    if (!rim) {
      rim = new Mesh(mesh.geometry, createRimMaterial());
      rim.userData[OUTLINE_CHILD_KEY] = true;
      rim.frustumCulled = mesh.frustumCulled;
      rim.castShadow = false;
      rim.receiveShadow = false;
      rim.raycast = () => { };
      mesh.add(rim);
    }
    const mat = rim.material as ShaderMaterial;
    mat.uniforms.uOpacity!.value = RIM_OPACITY_MAX * amount;
    rim.visible = true;
    rim.renderOrder = mesh.renderOrder + 1;
  } else if (rim) {
    rim.visible = false;
  }
}

/** Clone GLB materials so hover glow stays on one instance. */
export function cloneMeshMaterials(root: Object3D) {
  root.traverse((obj) => {
    const mesh = obj as Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((mat) => mat.clone());
    } else {
      mesh.material = mesh.material.clone();
    }
  });
}

/**
 * Per-instance emissive lift plus a fresnel rim overlay.
 * `amount` is 0–1 so hover can fade in and out.
 */
export function setObjectBenchHighlight(
  root: Object3D,
  amount: number,
) {
  const t = Math.min(1, Math.max(0, amount));
  root.traverse((obj) => {
    if (obj.userData?.[OUTLINE_CHILD_KEY]) return;
    const mesh = obj as Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    syncMeshRim(mesh, t);
    if (meshSkipsHighlight(mesh)) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of materials) {
      if (!mat || mat instanceof ShaderMaterial) continue;
      applyEmissive(mat, t);
    }
  });
}

/** Exponential ease toward 0 or 1. Returns the next amount. */
export function stepBenchHighlightAmount(
  current: number,
  highlighted: boolean,
  delta: number,
): number {
  const target = highlighted ? 1 : 0;
  const next = current + (target - current) * (1 - Math.exp(-delta / 0.09));
  if (Math.abs(next - target) < 0.01) return target;
  return next;
}
