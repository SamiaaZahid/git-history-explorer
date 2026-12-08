"use client";

import { useEffect, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

export type CommitCatState = "idle" | "hover" | "thinking" | "success" | "shrug";

interface CommitCatCanvasProps {
  state: CommitCatState;
  animationsEnabled: boolean;
  hopNonce: number;
  cursorOffset: { x: number; y: number };
}

function LyingCatModel({
  state,
  animationsEnabled,
  hopNonce,
  cursorOffset,
}: CommitCatCanvasProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Mesh>(null);
  const rightEyeRef = useRef<THREE.Mesh>(null);
  const leftEarRef = useRef<THREE.Mesh>(null);
  const rightEarRef = useRef<THREE.Mesh>(null);
  const tailSeg1Ref = useRef<THREE.Group>(null);
  const tailSeg2Ref = useRef<THREE.Group>(null);
  const tailSeg3Ref = useRef<THREE.Group>(null);

  const lastHopNonce = useRef(hopNonce);
  const hopVelocity = useRef(0);
  const hopY = useRef(0);

  useEffect(() => {
    if (hopNonce !== lastHopNonce.current) {
      lastHopNonce.current = hopNonce;
      hopVelocity.current = 0.12;
    }
  }, [hopNonce]);

  useEffect(() => {
    if (state === "success") {
      hopVelocity.current = 0.14;
    }
  }, [state]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();

    if (!animationsEnabled) {
      if (rootRef.current) rootRef.current.position.y = -0.22;
      if (headRef.current) headRef.current.rotation.set(0.08, -0.25, 0.06);
      if (tailSeg1Ref.current) tailSeg1Ref.current.rotation.set(0.2, 0.3, 0);
      if (tailSeg2Ref.current) tailSeg2Ref.current.rotation.set(0.15, 0.25, 0);
      if (tailSeg3Ref.current) tailSeg3Ref.current.rotation.set(0.1, 0.2, 0);
      return;
    }

    // Bounce on click or success
    if (hopY.current > 0 || hopVelocity.current > 0) {
      hopY.current += hopVelocity.current;
      hopVelocity.current -= dt * 0.85;
      if (hopY.current <= 0) {
        hopY.current = 0;
        hopVelocity.current = 0;
      }
    }

    const hoverLift = state === "hover" ? Math.abs(Math.sin(t * 5.5)) * 0.05 : 0;
    if (rootRef.current) {
      rootRef.current.position.y = -0.22 + hopY.current + hoverLift;
    }

    // Gentle breathing while lounging
    if (bodyRef.current) {
      const breath = 1 + Math.sin(t * 2.0) * 0.025;
      bodyRef.current.scale.set(1, breath, 1);
    }

    // Resting head gently follows cursor (smoothed, clamped)
    if (headRef.current) {
      const targetYaw = THREE.MathUtils.clamp(-0.22 + cursorOffset.x * 0.35, -0.55, 0.2);
      const targetPitch = THREE.MathUtils.clamp(0.06 - cursorOffset.y * 0.2, -0.15, 0.25);
      const stateTiltZ =
        state === "thinking"
          ? 0.2 + Math.sin(t * 1.8) * 0.06
          : state === "shrug"
          ? -0.16
          : 0.06;

      headRef.current.rotation.y = THREE.MathUtils.lerp(
        headRef.current.rotation.y,
        targetYaw,
        0.12
      );
      headRef.current.rotation.x = THREE.MathUtils.lerp(
        headRef.current.rotation.x,
        targetPitch,
        0.12
      );
      headRef.current.rotation.z = THREE.MathUtils.lerp(
        headRef.current.rotation.z,
        stateTiltZ,
        0.12
      );
    }

    // Gentle periodic blinking
    const blinkCycle = t % 4.0;
    const isBlinking = blinkCycle > 3.84;
    const eyeScaleY = isBlinking ? 0.12 : 1;
    if (leftEyeRef.current && rightEyeRef.current) {
      leftEyeRef.current.scale.y = THREE.MathUtils.lerp(
        leftEyeRef.current.scale.y,
        eyeScaleY,
        0.45
      );
      rightEyeRef.current.scale.y = THREE.MathUtils.lerp(
        rightEyeRef.current.scale.y,
        eyeScaleY,
        0.45
      );
    }

    // Subtle ear twitch
    const earCycle = t % 5.2;
    const earTwitch = earCycle > 4.92 ? Math.sin((earCycle - 4.92) * 28) * 0.16 : 0;
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = -0.22 + earTwitch;
    }
    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = 0.22;
    }

    // Relaxed tail twitch behind lounging body
    const tailSpeed = state === "thinking" ? 1.4 : state === "hover" ? 4.2 : 2.6;
    if (tailSeg1Ref.current && tailSeg2Ref.current && tailSeg3Ref.current) {
      tailSeg1Ref.current.rotation.y = Math.sin(t * tailSpeed) * 0.28;
      tailSeg2Ref.current.rotation.y = Math.sin(t * tailSpeed - 0.5) * 0.34;
      tailSeg3Ref.current.rotation.y = Math.sin(t * tailSpeed - 1.0) * 0.36;
    }
  });

  return (
    <group ref={rootRef} position={[0, -0.22, 0]} rotation={[0.08, -0.35, 0]}>
      {/* Horizontal lounging body */}
      <group ref={bodyRef}>
        <mesh position={[-0.08, 0.04, 0]} rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.26, 0.56, 8, 16]} />
          <meshStandardMaterial color="#8B5CF6" roughness={0.35} metalness={0.15} />
        </mesh>

        {/* Cyan collar ring around neck */}
        <mesh position={[0.26, 0.08, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.23, 0.03, 10, 24]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={0.55}
          />
        </mesh>

        {/* Front paws stretched forward comfortably */}
        <mesh position={[0.42, -0.14, 0.16]} rotation={[0, 0.2, Math.PI / 2]}>
          <capsuleGeometry args={[0.07, 0.22, 6, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.4} />
        </mesh>
        <mesh position={[0.4, -0.14, -0.16]} rotation={[0, -0.2, Math.PI / 2]}>
          <capsuleGeometry args={[0.07, 0.22, 6, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.4} />
        </mesh>

        {/* Relaxed back haunches */}
        <mesh position={[-0.34, -0.1, 0.18]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial color="#6D28D9" roughness={0.42} />
        </mesh>
        <mesh position={[-0.34, -0.1, -0.18]}>
          <sphereGeometry args={[0.14, 12, 12]} />
          <meshStandardMaterial color="#6D28D9" roughness={0.42} />
        </mesh>
      </group>

      {/* Resting / slightly tilted head */}
      <group ref={headRef} position={[0.38, 0.24, 0.04]}>
        <mesh>
          <sphereGeometry args={[0.31, 22, 22]} />
          <meshStandardMaterial color="#8B5CF6" roughness={0.32} metalness={0.15} />
        </mesh>

        {/* Cone ears */}
        <mesh ref={leftEarRef} position={[-0.02, 0.28, 0.18]} rotation={[0.15, 0, 0.22]}>
          <coneGeometry args={[0.1, 0.22, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.35} />
        </mesh>
        <mesh ref={rightEarRef} position={[-0.02, 0.28, -0.18]} rotation={[-0.15, 0, -0.22]}>
          <coneGeometry args={[0.1, 0.22, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.35} />
        </mesh>

        {/* Inner ear cyan accents */}
        <mesh position={[0.02, 0.26, 0.18]} rotation={[0.15, 0, 0.22]}>
          <coneGeometry args={[0.05, 0.13, 10]} />
          <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={0.45} />
        </mesh>
        <mesh position={[0.02, 0.26, -0.18]} rotation={[-0.15, 0, -0.22]}>
          <coneGeometry args={[0.05, 0.13, 10]} />
          <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={0.45} />
        </mesh>

        {/* Glowing cyan eyes */}
        <mesh ref={leftEyeRef} position={[0.27, 0.04, 0.12]}>
          <sphereGeometry args={[0.055, 14, 14]} />
          <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={1.25} />
        </mesh>
        <mesh ref={rightEyeRef} position={[0.27, 0.04, -0.12]}>
          <sphereGeometry args={[0.055, 14, 14]} />
          <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={1.25} />
        </mesh>

        {/* Small nose */}
        <mesh position={[0.31, -0.04, 0]}>
          <sphereGeometry args={[0.03, 10, 10]} />
          <meshStandardMaterial color="#F472B6" roughness={0.3} />
        </mesh>
      </group>

      {/* Relaxed tail curled out behind with cyan commit dot at tip */}
      <group ref={tailSeg1Ref} position={[-0.45, -0.04, 0]} rotation={[0.2, 0.2, 0.35]}>
        <mesh position={[-0.14, 0.08, 0]} rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.045, 0.2, 6, 10]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.4} />
        </mesh>
        <group ref={tailSeg2Ref} position={[-0.26, 0.12, 0]} rotation={[0, 0.25, 0.35]}>
          <mesh position={[-0.12, 0.06, 0]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.04, 0.18, 6, 10]} />
            <meshStandardMaterial color="#8B5CF6" roughness={0.4} />
          </mesh>
          <group ref={tailSeg3Ref} position={[-0.22, 0.1, 0]} rotation={[0, 0.2, 0.3]}>
            <mesh position={[-0.1, 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
              <capsuleGeometry args={[0.034, 0.15, 6, 10]} />
              <meshStandardMaterial color="#A78BFA" roughness={0.4} />
            </mesh>
            <mesh position={[-0.2, 0.08, 0]}>
              <sphereGeometry args={[0.065, 12, 12]} />
              <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={1.3} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * Compact transparent Three.js Canvas rendering the lying-down 3D Commit Cat mascot.
 */
export default function CommitCatCanvas(props: CommitCatCanvasProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0.15, 0.55, 2.35], fov: 36 }}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      style={{ width: "100%", height: "100%", background: "transparent" }}
      aria-hidden="true"
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[2.5, 4, 3]} intensity={1.2} color="#FFFFFF" />
      <pointLight position={[-2, 1, 2]} intensity={0.85} color="#22D3EE" />
      <LyingCatModel {...props} />
    </Canvas>
  );
}
