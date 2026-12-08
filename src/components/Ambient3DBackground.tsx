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

interface FloatingCircleDef {
  basePos: [number, number, number];
  radius: number;
  thickness: number;
  color: string;
  speed: number;
  phase: number;
  tiltX: number;
  tiltY: number;
}

const NODE_COUNT = 28;
const CONNECTION_MAX_DIST = 2.75;
const DUST_COUNT = 110;

const _tmpVec = new THREE.Vector3();

/**
 * Universal continuous infinite-loop 3D neural network + large spaced-out moving circles
 * with smooth cursor reactivity (tilt/shift, nearest-node highlight, and circle response).
 * Pauses automatically when the browser tab is hidden.
 */
export function Ambient3DBackground({ tabVisible }: Ambient3DBackgroundProps) {
  const rootGroupRef = useRef<THREE.Group>(null);
  const circlesGroupRef = useRef<THREE.Group>(null);
  const dustRef = useRef<THREE.Points>(null);
  const nodeMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const circleMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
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
      const radiusX = 3.7 * Math.sqrt(1 - (t - 0.5) * (t - 0.5) * 2.1);
      const x = Math.cos(angle) * radiusX;
      const y = (t - 0.5) * 4.4 + Math.sin(i * 1.7) * 0.35;
      const z = Math.sin(angle) * 1.5 - 1.3;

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

  // Large spaced-out moving circles at distinct positions and depths (no spirals)
  const circles = useMemo<FloatingCircleDef[]>(
    () => [
      {
        basePos: [-2.9, 1.35, -2.4],
        radius: 1.35,
        thickness: 0.018,
        color: "#22D3EE",
        speed: 0.22,
        phase: 0.0,
        tiltX: 0.35,
        tiltY: 0.25,
      },
      {
        basePos: [2.85, -1.1, -2.6],
        radius: 1.55,
        thickness: 0.02,
        color: "#8B5CF6",
        speed: 0.18,
        phase: 1.4,
        tiltX: -0.28,
        tiltY: -0.32,
      },
      {
        basePos: [0.2, 0.2, -3.1],
        radius: 2.15,
        thickness: 0.016,
        color: "#A78BFA",
        speed: 0.14,
        phase: 2.7,
        tiltX: 0.18,
        tiltY: -0.2,
      },
      {
        basePos: [-2.4, -1.55, -2.0],
        radius: 1.05,
        thickness: 0.015,
        color: "#38BDF8",
        speed: 0.26,
        phase: 3.9,
        tiltX: -0.4,
        tiltY: 0.3,
      },
      {
        basePos: [2.45, 1.55, -2.2],
        radius: 1.15,
        thickness: 0.015,
        color: "#22D3EE",
        speed: 0.24,
        phase: 5.1,
        tiltX: 0.32,
        tiltY: -0.38,
      },
    ],
    []
  );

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

    // Cursor-reactive tilt & shift on the neural network
    if (rootGroupRef.current) {
      rootGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        rootGroupRef.current.rotation.y,
        sp.x * 0.2 + Math.sin(t * 0.2) * 0.06,
        0.06
      );
      rootGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        rootGroupRef.current.rotation.x,
        -sp.y * 0.14 + Math.cos(t * 0.17) * 0.04,
        0.06
      );
      rootGroupRef.current.position.x = THREE.MathUtils.lerp(
        rootGroupRef.current.position.x,
        sp.x * 0.24,
        0.05
      );
      rootGroupRef.current.position.y = THREE.MathUtils.lerp(
        rootGroupRef.current.position.y,
        sp.y * 0.16 + Math.sin(t * 0.35) * 0.06,
        0.05
      );
    }

    // Large spaced-out moving circles: infinite drift + cursor tilt/shift
    if (circlesGroupRef.current) {
      circlesGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        circlesGroupRef.current.rotation.y,
        sp.x * 0.14,
        0.05
      );
      circlesGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        circlesGroupRef.current.rotation.x,
        -sp.y * 0.1,
        0.05
      );
    }

    for (let i = 0; i < circles.length; i += 1) {
      const mesh = circleMeshRefs.current[i];
      if (!mesh) continue;
      const c = circles[i];
      mesh.position.x =
        c.basePos[0] + Math.sin(t * c.speed + c.phase) * 0.35 + sp.x * 0.18;
      mesh.position.y =
        c.basePos[1] + Math.cos(t * c.speed * 0.9 + c.phase) * 0.28 + sp.y * 0.14;
      mesh.rotation.x = c.tiltX + Math.sin(t * c.speed * 0.7 + c.phase) * 0.15;
      mesh.rotation.y = c.tiltY + Math.cos(t * c.speed * 0.6 + c.phase) * 0.18;
    }

    // Nearest-node highlight & organic breathing pulse
    const cursorWorldX = sp.x * 3.8;
    const cursorWorldY = sp.y * 2.3;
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
      const proximity = Math.max(0, 1 - dist / 2.3);
      const targetScale = pulse + proximity * 0.75;
      mesh.scale.setScalar(
        THREE.MathUtils.lerp(mesh.scale.x, targetScale, 0.12)
      );

      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.75 + proximity * 1.65;
      mat.opacity = 0.6 + proximity * 0.38;
    }

    if (dustRef.current) {
      dustRef.current.rotation.y = t * 0.016;
    }
  });

  return (
    <>
      <ambientLight intensity={0.7} />
      <pointLight position={[3, 3, 2]} intensity={1.2} color="#8B5CF6" />
      <pointLight position={[-3, -2, 2]} intensity={1.0} color="#22D3EE" />

      {/* Large spaced-out moving circles */}
      <group ref={circlesGroupRef}>
        {circles.map((c, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              circleMeshRefs.current[idx] = el;
            }}
            position={c.basePos}
            rotation={[c.tiltX, c.tiltY, 0]}
          >
            <torusGeometry args={[c.radius, c.thickness, 12, 72]} />
            <meshBasicMaterial color={c.color} transparent opacity={0.26} />
          </mesh>
        ))}
      </group>

      {/* 3D Neural Network */}
      <group ref={rootGroupRef}>
        <lineSegments geometry={networkEdgeGeo}>
          <lineBasicMaterial color="#8B5CF6" transparent opacity={0.24} />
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
              opacity={0.62}
            />
          </mesh>
        ))}
      </group>

      {/* Deep ambient particles */}
      <points ref={dustRef} geometry={dustGeo}>
        <pointsMaterial
          color="#A5F3FC"
          size={0.03}
          transparent
          opacity={0.32}
          sizeAttenuation
        />
      </points>
    </>
  );
}
