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
  phase: number;
}

/**
 * Lightweight Three.js 3D scene representing floating repository commit nodes,
 * curved branch arcs, and subtle depth particles with pointer parallax.
 * Only animates while the tab is visible and quality is not "off".
 */
export function Ambient3DBackground({
  quality,
  tabVisible,
}: Ambient3DBackgroundProps) {
  const groupRef = useRef<THREE.Group>(null);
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
      { position: [-2.8, 1.3, -1.5], scale: 0.14, color: "#8B5CF6", phase: 0.2 },
      { position: [-1.4, 0.4, -0.8], scale: 0.11, color: "#22D3EE", phase: 1.1 },
      { position: [0.1, 1.5, -1.8], scale: 0.15, color: "#8B5CF6", phase: 2.0 },
      { position: [1.6, 0.7, -1.0], scale: 0.12, color: "#22D3EE", phase: 2.8 },
      { position: [2.7, -0.5, -1.4], scale: 0.13, color: "#8B5CF6", phase: 3.7 },
      { position: [-2.1, -1.2, -1.2], scale: 0.1, color: "#22D3EE", phase: 4.5 },
      { position: [0.5, -1.1, -1.6], scale: 0.12, color: "#A78BFA", phase: 5.2 },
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
      new THREE.TubeGeometry(curve1, 36, 0.015, 6, false),
      new THREE.TubeGeometry(curve2, 28, 0.012, 6, false),
    ];
  }, []);

  const particleGeo = useMemo(() => {
    const count = quality === "high" ? 120 : 45;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      // Deterministic pseudo-random distribution so SSR/CSR match cleanly
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 39.425) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      positions[i * 3] = (r1 - 0.5) * 9;
      positions[i * 3 + 1] = (r2 - 0.5) * 5.5;
      positions[i * 3 + 2] = -0.5 - r3 * 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [quality]);

  useFrame(({ clock }) => {
    if (!tabVisible) return;
    const t = clock.getElapsedTime();

    if (groupRef.current) {
      const targetRotY = pointerRef.current.x * 0.08;
      const targetRotX = -pointerRef.current.y * 0.05;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        targetRotY,
        0.04
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        targetRotX,
        0.04
      );
      groupRef.current.position.y = Math.sin(t * 0.35) * 0.06;
    }

    if (particlesRef.current) {
      particlesRef.current.rotation.y = t * 0.015;
    }
  });

  return (
    <>
      <ambientLight intensity={0.6} />
      <pointLight position={[3, 3, 2]} intensity={0.9} color="#8B5CF6" />
      <pointLight position={[-3, -2, 2]} intensity={0.7} color="#22D3EE" />

      <group ref={groupRef}>
        {branchArcs.map((geo, idx) => (
          <mesh key={idx} geometry={geo}>
            <meshBasicMaterial
              color={idx === 0 ? "#8B5CF6" : "#22D3EE"}
              transparent
              opacity={0.22}
            />
          </mesh>
        ))}

        {nodeDefs.map((node, idx) => (
          <mesh key={idx} position={node.position}>
            <sphereGeometry args={[node.scale, 14, 14]} />
            <meshStandardMaterial
              color={node.color}
              emissive={node.color}
              emissiveIntensity={0.65}
              transparent
              opacity={0.45}
            />
          </mesh>
        ))}
      </group>

      <points ref={particlesRef} geometry={particleGeo}>
        <pointsMaterial
          color="#A5F3FC"
          size={0.032}
          transparent
          opacity={0.35}
          sizeAttenuation
        />
      </points>
    </>
  );
}
