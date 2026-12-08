"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SceneQuality } from "@/lib/sceneQuality";

interface Ambient3DBackgroundProps {
  quality: SceneQuality;
  tabVisible: boolean;
}

interface NodeDef {
  position: [number, number, number];
  scale: number;
  color: string;
}

/**
 * Flowing dark aurora glow & subtle animated commit mesh in Three.js / WebGL
 * with pointer parallax. Pauses automatically when tab is hidden.
 */
export function Ambient3DBackground({
  quality,
  tabVisible,
}: Ambient3DBackgroundProps) {
  const groupRef = useRef<THREE.Group>(null);
  const auroraRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.Points>(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerRef.current = { x: nx, y: ny };
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  const nodeDefs = useMemo<NodeDef[]>(() => {
    const base: NodeDef[] = [
      { position: [-2.8, 1.3, -1.5], scale: 0.14, color: "#8B5CF6" },
      { position: [-1.4, 0.4, -0.8], scale: 0.11, color: "#22D3EE" },
      { position: [0.1, 1.5, -1.8], scale: 0.15, color: "#A78BFA" },
      { position: [1.6, 0.7, -1.0], scale: 0.12, color: "#22D3EE" },
      { position: [2.7, -0.5, -1.4], scale: 0.13, color: "#8B5CF6" },
      { position: [-2.1, -1.2, -1.2], scale: 0.1, color: "#38BDF8" },
      { position: [0.5, -1.1, -1.6], scale: 0.12, color: "#8B5CF6" },
    ];
    return quality === "low" ? base.slice(0, 4) : base;
  }, [quality]);

  const branchArcs = useMemo(() => {
    const curve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.4, 1.4, -1.6),
      new THREE.Vector3(-1.4, 0.4, -0.8),
      new THREE.Vector3(0.6, 0.9, -1.3),
      new THREE.Vector3(2.8, -0.5, -1.4),
    ]);
    const curve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.1, -1.2, -1.2),
      new THREE.Vector3(-0.3, -0.4, -1.1),
      new THREE.Vector3(1.6, 0.7, -1.0),
    ]);
    return [
      new THREE.TubeGeometry(curve1, 36, 0.016, 6, false),
      new THREE.TubeGeometry(curve2, 28, 0.013, 6, false),
    ];
  }, []);

  const particleGeo = useMemo(() => {
    const count = quality === "high" ? 130 : 48;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 39.425) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      positions[i * 3] = (r1 - 0.5) * 9.5;
      positions[i * 3 + 1] = (r2 - 0.5) * 5.8;
      positions[i * 3 + 2] = -0.5 - r3 * 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [quality]);

  useFrame(({ clock }) => {
    if (!tabVisible) return;
    const t = clock.getElapsedTime();

    if (auroraRef.current) {
      auroraRef.current.rotation.z = Math.sin(t * 0.22) * 0.14;
      auroraRef.current.position.x = Math.sin(t * 0.18) * 0.35;
      auroraRef.current.position.y = Math.cos(t * 0.15) * 0.22;
    }

    if (groupRef.current) {
      const targetRotY = pointerRef.current.x * 0.1;
      const targetRotX = -pointerRef.current.y * 0.06;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        targetRotY,
        0.05
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        targetRotX,
        0.05
      );
      groupRef.current.position.y = Math.sin(t * 0.4) * 0.07;
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y = t * 0.02;
    }
  });

  return (
    <>
      <ambientLight intensity={0.65} />
      <pointLight position={[3, 3, 2]} intensity={1.1} color="#8B5CF6" />
      <pointLight position={[-3, -2, 2]} intensity={0.9} color="#22D3EE" />

      {/* Multi-layer flowing aurora ribbons */}
      <group ref={auroraRef} position={[0, 0.2, -3.5]}>
        <mesh position={[-1.4, 0.8, 0]} rotation={[0.3, 0.2, 0.4]}>
          <torusKnotGeometry args={[2.2, 0.45, 64, 12, 2, 3]} />
          <meshBasicMaterial color="#8B5CF6" transparent opacity={0.075} />
        </mesh>
        <mesh position={[1.5, -0.6, -0.4]} rotation={[-0.2, -0.3, -0.3]}>
          <torusKnotGeometry args={[1.9, 0.4, 56, 10, 3, 2]} />
          <meshBasicMaterial color="#22D3EE" transparent opacity={0.065} />
        </mesh>
      </group>

      {/* Commit nodes & branch arcs */}
      <group ref={groupRef}>
        {branchArcs.map((geo, idx) => (
          <mesh key={idx} geometry={geo}>
            <meshBasicMaterial
              color={idx === 0 ? "#8B5CF6" : "#22D3EE"}
              transparent
              opacity={0.28}
            />
          </mesh>
        ))}

        {nodeDefs.map((node, idx) => (
          <mesh key={idx} position={node.position}>
            <sphereGeometry args={[node.scale, 14, 14]} />
            <meshStandardMaterial
              color={node.color}
              emissive={node.color}
              emissiveIntensity={0.8}
              transparent
              opacity={0.55}
            />
          </mesh>
        ))}
      </group>

      <points ref={particlesRef} geometry={particleGeo}>
        <pointsMaterial
          color="#A5F3FC"
          size={0.036}
          transparent
          opacity={0.42}
          sizeAttenuation
        />
      </points>
    </>
  );
}
