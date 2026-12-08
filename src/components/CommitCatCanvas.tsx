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

function CatModel({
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
  const leftArmRef = useRef<THREE.Mesh>(null);
  const rightArmRef = useRef<THREE.Mesh>(null);

  const lastHopNonce = useRef(hopNonce);
  const hopVelocity = useRef(0);
  const hopY = useRef(0);

  useEffect(() => {
    if (hopNonce !== lastHopNonce.current) {
      lastHopNonce.current = hopNonce;
      hopVelocity.current = 0.14;
    }
  }, [hopNonce]);

  useEffect(() => {
    if (state === "success") {
      hopVelocity.current = 0.16;
    }
  }, [state]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();

    if (!animationsEnabled) {
      // Static neutral pose when reduced motion or animations-off is active
      if (rootRef.current) rootRef.current.position.y = -0.35;
      if (headRef.current) headRef.current.rotation.set(0, 0, 0);
      if (tailSeg1Ref.current) tailSeg1Ref.current.rotation.set(0.4, 0, 0.2);
      if (tailSeg2Ref.current) tailSeg2Ref.current.rotation.set(0.3, 0, 0.15);
      if (tailSeg3Ref.current) tailSeg3Ref.current.rotation.set(0.25, 0, 0.1);
      return;
    }

    // 1. Hop physics (on click or success)
    if (hopY.current > 0 || hopVelocity.current > 0) {
      hopY.current += hopVelocity.current;
      hopVelocity.current -= dt * 0.85;
      if (hopY.current <= 0) {
        hopY.current = 0;
        hopVelocity.current = 0;
      }
    }

    // 2. Hover bounce + base upright position
    const hoverBounce = state === "hover" ? Math.abs(Math.sin(t * 6)) * 0.08 : 0;
    if (rootRef.current) {
      rootRef.current.position.y = -0.35 + hopY.current + hoverBounce;
    }

    // 3. Breathing on torso
    if (bodyRef.current) {
      const breath = 1 + Math.sin(t * 2.2) * 0.025;
      bodyRef.current.scale.set(1, breath, 1);
    }

    // 4. Head & eyes follow cursor (smoothed, clamped) + thinking/shrug poses
    if (headRef.current) {
      const targetYaw = THREE.MathUtils.clamp(cursorOffset.x * 0.45, -0.45, 0.45);
      const targetPitch = THREE.MathUtils.clamp(-cursorOffset.y * 0.28, -0.25, 0.25);
      const stateTiltZ =
        state === "thinking"
          ? 0.22 + Math.sin(t * 1.6) * 0.05
          : state === "shrug"
          ? -0.18
          : 0;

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

    // 5. Blinking every ~4 seconds
    const blinkCycle = t % 4.2;
    const isBlinking = blinkCycle > 4.02;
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

    // 6. Occasional ear twitch
    const earCycle = t % 5.5;
    const earTwitch = earCycle > 5.2 ? Math.sin((earCycle - 5.2) * 28) * 0.18 : 0;
    if (rightEarRef.current) {
      rightEarRef.current.rotation.z = -0.22 + earTwitch;
    }
    if (leftEarRef.current) {
      leftEarRef.current.rotation.z = 0.22;
    }

    // 7. Chained sine-wave tail wag (slows when thinking)
    const tailSpeed = state === "thinking" ? 1.5 : state === "hover" ? 4.8 : 3.0;
    if (tailSeg1Ref.current && tailSeg2Ref.current && tailSeg3Ref.current) {
      tailSeg1Ref.current.rotation.z = Math.sin(t * tailSpeed) * 0.35;
      tailSeg2Ref.current.rotation.z = Math.sin(t * tailSpeed - 0.6) * 0.4;
      tailSeg3Ref.current.rotation.z = Math.sin(t * tailSpeed - 1.2) * 0.42;
    }

    // 8. Shrug paws raise slightly when state === "shrug"
    if (leftArmRef.current && rightArmRef.current) {
      const targetArmZ = state === "shrug" ? 0.55 : 0.1;
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(
        leftArmRef.current.rotation.z,
        targetArmZ,
        0.15
      );
      rightArmRef.current.rotation.z = THREE.MathUtils.lerp(
        rightArmRef.current.rotation.z,
        -targetArmZ,
        0.15
      );
    }
  });

  return (
    <group ref={rootRef} position={[0, -0.35, 0]} rotation={[0, -0.15, 0]}>
      {/* Upright seated rounded body */}
      <group ref={bodyRef}>
        <mesh position={[0, 0.22, 0]} castShadow>
          <capsuleGeometry args={[0.34, 0.36, 8, 16]} />
          <meshStandardMaterial color="#8B5CF6" roughness={0.35} metalness={0.15} />
        </mesh>

        {/* Cyan belly accent */}
        <mesh position={[0, 0.22, 0.28]}>
          <sphereGeometry args={[0.2, 16, 16]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={0.25}
            roughness={0.4}
          />
        </mesh>

        {/* Collar ring */}
        <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.29, 0.035, 10, 24]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={0.5}
          />
        </mesh>

        {/* Front paws */}
        <mesh ref={leftArmRef} position={[-0.26, 0.16, 0.24]} rotation={[0.3, 0, 0.1]}>
          <capsuleGeometry args={[0.085, 0.18, 6, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.4} />
        </mesh>
        <mesh ref={rightArmRef} position={[0.26, 0.16, 0.24]} rotation={[0.3, 0, -0.1]}>
          <capsuleGeometry args={[0.085, 0.18, 6, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.4} />
        </mesh>

        {/* Seated haunches / feet */}
        <mesh position={[-0.22, -0.04, 0.22]}>
          <sphereGeometry args={[0.13, 12, 12]} />
          <meshStandardMaterial color="#6D28D9" roughness={0.45} />
        </mesh>
        <mesh position={[0.22, -0.04, 0.22]}>
          <sphereGeometry args={[0.13, 12, 12]} />
          <meshStandardMaterial color="#6D28D9" roughness={0.45} />
        </mesh>
      </group>

      {/* Head group */}
      <group ref={headRef} position={[0, 0.82, 0.04]}>
        <mesh>
          <sphereGeometry args={[0.38, 24, 24]} />
          <meshStandardMaterial color="#8B5CF6" roughness={0.32} metalness={0.15} />
        </mesh>

        {/* Cone ears */}
        <mesh ref={leftEarRef} position={[-0.24, 0.34, 0]} rotation={[0, 0, 0.22]}>
          <coneGeometry args={[0.13, 0.28, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.35} />
        </mesh>
        <mesh ref={rightEarRef} position={[0.24, 0.34, 0]} rotation={[0, 0, -0.22]}>
          <coneGeometry args={[0.13, 0.28, 12]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.35} />
        </mesh>

        {/* Inner ear cyan accents */}
        <mesh position={[-0.24, 0.32, 0.05]} rotation={[0, 0, 0.22]}>
          <coneGeometry args={[0.065, 0.16, 10]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={0.4}
          />
        </mesh>
        <mesh position={[0.24, 0.32, 0.05]} rotation={[0, 0, -0.22]}>
          <coneGeometry args={[0.065, 0.16, 10]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={0.4}
          />
        </mesh>

        {/* Glowing cyan eyes */}
        <mesh ref={leftEyeRef} position={[-0.14, 0.04, 0.33]}>
          <sphereGeometry args={[0.068, 14, 14]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={1.2}
          />
        </mesh>
        <mesh ref={rightEyeRef} position={[0.14, 0.04, 0.33]}>
          <sphereGeometry args={[0.068, 14, 14]} />
          <meshStandardMaterial
            color="#22D3EE"
            emissive="#22D3EE"
            emissiveIntensity={1.2}
          />
        </mesh>

        {/* Small nose */}
        <mesh position={[0, -0.05, 0.38]}>
          <sphereGeometry args={[0.036, 10, 10]} />
          <meshStandardMaterial color="#F472B6" roughness={0.3} />
        </mesh>
      </group>

      {/* Chained tail with glowing commit dot at the tip */}
      <group ref={tailSeg1Ref} position={[0, 0.06, -0.32]} rotation={[0.5, 0, 0]}>
        <mesh position={[0, 0.14, -0.04]}>
          <capsuleGeometry args={[0.055, 0.22, 6, 10]} />
          <meshStandardMaterial color="#7C3AED" roughness={0.4} />
        </mesh>
        <group ref={tailSeg2Ref} position={[0, 0.28, -0.08]} rotation={[0.35, 0, 0]}>
          <mesh position={[0, 0.13, -0.03]}>
            <capsuleGeometry args={[0.048, 0.2, 6, 10]} />
            <meshStandardMaterial color="#8B5CF6" roughness={0.4} />
          </mesh>
          <group ref={tailSeg3Ref} position={[0, 0.25, -0.06]} rotation={[0.3, 0, 0]}>
            <mesh position={[0, 0.11, -0.02]}>
              <capsuleGeometry args={[0.04, 0.16, 6, 10]} />
              <meshStandardMaterial color="#A78BFA" roughness={0.4} />
            </mesh>
            {/* Commit dot at tail tip */}
            <mesh position={[0, 0.24, -0.03]}>
              <sphereGeometry args={[0.075, 14, 14]} />
              <meshStandardMaterial
                color="#22D3EE"
                emissive="#22D3EE"
                emissiveIntensity={1.3}
              />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * Transparent Three.js / React Three Fiber canvas (180x180, dpr max 1.5)
 * rendering the upright 3D Commit Cat mascot.
 */
export default function CommitCatCanvas(props: CommitCatCanvasProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 0.45, 2.75], fov: 38 }}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      style={{ width: "100%", height: "100%", background: "transparent" }}
      aria-hidden="true"
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[2.5, 4, 3]} intensity={1.2} color="#FFFFFF" />
      <pointLight position={[-2, 1, 2]} intensity={0.8} color="#22D3EE" />
      <CatModel {...props} />
    </Canvas>
  );
}
