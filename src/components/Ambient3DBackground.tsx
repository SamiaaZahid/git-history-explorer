"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface Ambient3DBackgroundProps {
  tabVisible: boolean;
}

interface NeuralNodeDef {
  basePos: [number, number, number];
  scale: number;
  color: string;
  phase: number;
}

const NODE_COUNT = 26;
const CONNECTION_MAX_DIST = 2.65;
const SPHERE_POINT_COUNT = 240;
const DUST_COUNT = 120;

const _tmpVec = new THREE.Vector3();

/**
 * Continuous infinite-loop 3D neural network, dotted Fibonacci sphere,
 * orbital streaks, and aurora glow with smooth cursor reactivity
 * (tilt/shift, nearest-node highlight, and aurora response).
 * Pauses automatically when the browser tab is hidden.
 */
export function Ambient3DBackground({ tabVisible }: Ambient3DBackgroundProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const auroraGroupRef = useRef<THREE.Group>(null);
  const sphereGroupRef = useRef<THREE.Group>(null);
  const orbitsGroupRef = useRef<THREE.Group>(null);
  const dustRef = useRef<THREE.Points>(null);
  const auroraMat1Ref = useRef<THREE.MeshBasicMaterial>(null);
  const auroraMat2Ref = useRef<THREE.MeshBasicMaterial>(null);
  const nodeMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const pointerRef = useRef({ x: 0, y: 0 });
  const smoothPointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      pointerRef.current = { x: nx, y: ny };
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  // Deterministic 3D neural network nodes + edges
  const { neuralNodes, networkEdgeGeo } = useMemo(() => {
    const nodes: NeuralNodeDef[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < NODE_COUNT; i += 1) {
      const t = (i + 0.5) / NODE_COUNT;
      const angle = i * goldenAngle;
      const radiusX = 3.4 * Math.sqrt(1 - (t - 0.5) * (t - 0.5) * 2.2);
      const x = Math.cos(angle) * radiusX;
      const y = (t - 0.5) * 4.2 + Math.sin(i * 1.7) * 0.35;
      const z = Math.sin(angle) * 1.6 - 1.4;

      nodes.push({
        basePos: [x, y, z],
        scale: 0.065 + (i % 4) * 0.018,
        color: i % 3 === 0 ? "#22D3EE" : i % 3 === 1 ? "#8B5CF6" : "#A78BFA",
        phase: i * 0.65,
      });
    }

    const edgePositions: number[] = [];
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i].basePos;
        const b = nodes[j].basePos;
        const dx = a[0] - b[0];
        const dy = a[1] - b[1];
        const dz = a[2] - b[2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist <= CONNECTION_MAX_DIST) {
          edgePositions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
        }
      }
    }

    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(edgePositions, 3)
    );

    return { neuralNodes: nodes, networkEdgeGeo: edgeGeo };
  }, []);

  // Dotted Fibonacci sphere
  const sphereGeo = useMemo(() => {
    const positions = new Float32Array(SPHERE_POINT_COUNT * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const radius = 1.95;

    for (let i = 0; i < SPHERE_POINT_COUNT; i += 1) {
      const y = 1 - (i / (SPHERE_POINT_COUNT - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      positions[i * 3] = Math.cos(theta) * r * radius;
      positions[i * 3 + 1] = y * radius;
      positions[i * 3 + 2] = Math.sin(theta) * r * radius;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  // Orbital streak arcs around the dotted sphere
  const orbitalStreaks = useMemo(() => {
    const makeRing = (rx: number, rz: number, tiltX: number, tiltZ: number) => {
      const pts: THREE.Vector3[] = [];
      const segments = 56;
      for (let i = 0; i <= segments; i += 1) {
        const theta = (i / segments) * Math.PI * 2;
        const v = new THREE.Vector3(
          Math.cos(theta) * rx,
          0,
          Math.sin(theta) * rz
        );
        v.applyEuler(new THREE.Euler(tiltX, 0, tiltZ));
        pts.push(v);
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      return new THREE.TubeGeometry(curve, 72, 0.011, 6, true);
    };

    return [
      { geo: makeRing(2.45, 2.25, 0.48, 0.28), color: "#22D3EE", opacity: 0.34 },
      { geo: makeRing(2.75, 2.4, -0.55, 0.42), color: "#8B5CF6", opacity: 0.3 },
      { geo: makeRing(2.2, 2.6, 0.22, -0.62), color: "#A78BFA", opacity: 0.24 },
    ];
  }, []);

  // Ambient floating particles
  const dustGeo = useMemo(() => {
    const positions = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i += 1) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 39.425) * 43758.5453;
      positions[i * 3] = (s1 - Math.floor(s1) - 0.5) * 11;
      positions[i * 3 + 1] = (s2 - Math.floor(s2) - 0.5) * 6.5;
      positions[i * 3 + 2] = -0.6 - (s3 - Math.floor(s3)) * 4.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useFrame(({ clock }) => {
    if (!tabVisible) return;
    const t = clock.getElapsedTime();

    // Smooth cursor tracking
    const sp = smoothPointerRef.current;
    sp.x = THREE.MathUtils.lerp(sp.x, pointerRef.current.x, 0.06);
    sp.y = THREE.MathUtils.lerp(sp.y, pointerRef.current.y, 0.06);

    // Cursor-reactive tilt & subtle shift on the neural network root
    if (rootGroupRef.current) {
      rootGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        rootGroupRef.current.rotation.y,
        sp.x * 0.18 + Math.sin(t * 0.2) * 0.06,
        0.06
      );
      rootGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        rootGroupRef.current.rotation.x,
        -sp.y * 0.12 + Math.cos(t * 0.17) * 0.04,
        0.06
      );
      rootGroupRef.current.position.x = THREE.MathUtils.lerp(
        rootGroupRef.current.position.x,
        sp.x * 0.22,
        0.05
      );
      rootGroupRef.current.position.y = THREE.MathUtils.lerp(
        rootGroupRef.current.position.y,
        sp.y * 0.14 + Math.sin(t * 0.35) * 0.06,
        0.05
      );
    }

    // Continuous infinite-loop rotation on dotted sphere & orbital streaks
    if (sphereGroupRef.current) {
      sphereGroupRef.current.rotation.y = t * 0.11 + sp.x * 0.2;
      sphereGroupRef.current.rotation.x = Math.sin(t * 0.14) * 0.18 - sp.y * 0.12;
    }

    if (orbitsGroupRef.current) {
      orbitsGroupRef.current.rotation.z = t * 0.08;
      orbitsGroupRef.current.rotation.y = -t * 0.06 + sp.x * 0.15;
    }

    // Cursor-reactive aurora glow
    if (auroraGroupRef.current) {
      auroraGroupRef.current.rotation.z = Math.sin(t * 0.2) * 0.16 + sp.x * 0.08;
      auroraGroupRef.current.position.x = Math.sin(t * 0.16) * 0.4 + sp.x * 0.45;
      auroraGroupRef.current.position.y = Math.cos(t * 0.14) * 0.25 + sp.y * 0.35;
    }

    const pointerMagnitude = Math.min(1, Math.hypot(sp.x, sp.y));
    if (auroraMat1Ref.current) {
      auroraMat1Ref.current.opacity = 0.075 + pointerMagnitude * 0.035;
    }
    if (auroraMat2Ref.current) {
      auroraMat2Ref.current.opacity = 0.065 + pointerMagnitude * 0.035;
    }

    // Nearest-node highlight & organic breathing pulse
    const cursorWorldX = sp.x * 3.6;
    const cursorWorldY = sp.y * 2.2;
    for (let i = 0; i < neuralNodes.length; i += 1) {
      const mesh = nodeMeshRefs.current[i];
      if (!mesh) continue;
      const def = neuralNodes[i];
      const pulse = 1 + Math.sin(t * 1.4 + def.phase) * 0.08;

      _tmpVec.set(def.basePos[0], def.basePos[1], def.basePos[2]);
      const dist = Math.hypot(
        _tmpVec.x - cursorWorldX,
        _tmpVec.y - cursorWorldY
      );
      const proximity = Math.max(0, 1 - dist / 2.2);
      const targetScale = pulse + proximity * 0.75;
      mesh.scale.setScalar(
        THREE.MathUtils.lerp(mesh.scale.x, targetScale, 0.12)
      );

      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.7 + proximity * 1.6;
      mat.opacity = 0.55 + proximity * 0.4;
    }

    if (dustRef.current) {
      dustRef.current.rotation.y = t * 0.018;
    }
  });

  return (
    <>
      <ambientLight intensity={0.7} />
      <pointLight position={[3, 3, 2]} intensity={1.2} color="#8B5CF6" />
      <pointLight position={[-3, -2, 2]} intensity={1.0} color="#22D3EE" />

      {/* Flowing cursor-reactive aurora ribbons */}
      <group ref={auroraGroupRef} position={[0, 0.15, -3.6]}>
        <mesh position={[-1.4, 0.8, 0]} rotation={[0.3, 0.2, 0.4]}>
          <torusKnotGeometry args={[2.25, 0.45, 64, 12, 2, 3]} />
          <meshBasicMaterial
            ref={auroraMat1Ref}
            color="#8B5CF6"
            transparent
            opacity={0.075}
          />
        </mesh>
        <mesh position={[1.5, -0.6, -0.4]} rotation={[-0.2, -0.3, -0.3]}>
          <torusKnotGeometry args={[1.95, 0.4, 56, 10, 3, 2]} />
          <meshBasicMaterial
            ref={auroraMat2Ref}
            color="#22D3EE"
            transparent
            opacity={0.065}
          />
        </mesh>
      </group>

      {/* Neural network + dotted sphere + orbital streaks */}
      <group ref={rootGroupRef}>
        <lineSegments geometry={networkEdgeGeo}>
          <lineBasicMaterial color="#8B5CF6" transparent opacity={0.22} />
        </lineSegments>

        {neuralNodes.map((node, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              nodeMeshRefs.current[idx] = el;
            }}
            position={node.basePos}
          >
            <sphereGeometry args={[node.scale, 14, 14]} />
            <meshStandardMaterial
              color={node.color}
              emissive={node.color}
              emissiveIntensity={0.75}
              transparent
              opacity={0.6}
            />
          </mesh>
        ))}

        {/* Dotted Fibonacci sphere */}
        <group ref={sphereGroupRef} position={[0, 0, -1.5]}>
          <points geometry={sphereGeo}>
            <pointsMaterial
              color="#67E8F9"
              size={0.032}
              transparent
              opacity={0.45}
              sizeAttenuation
            />
          </points>
        </group>

        {/* Orbital streak rings */}
        <group ref={orbitsGroupRef} position={[0, 0, -1.5]}>
          {orbitalStreaks.map((ring, idx) => (
            <mesh key={idx} geometry={ring.geo}>
              <meshBasicMaterial
                color={ring.color}
                transparent
                opacity={ring.opacity}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* Deep ambient star/commit dust */}
      <points ref={dustRef} geometry={dustGeo}>
        <pointsMaterial
          color="#A5F3FC"
          size={0.03}
          transparent
          opacity={0.35}
          sizeAttenuation
        />
      </points>
    </>
  );
}
