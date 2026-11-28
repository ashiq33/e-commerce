import { Canvas, useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';

// A single gold torus-knot with a few floating beige spheres. Deliberately tiny: no models, no textures,
// no post-processing. It follows the pointer a little (parallax) and rotates slowly.
function Knot() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state, dt) => {
    const m = ref.current;
    if (!m) return;
    m.rotation.y += dt * 0.3;
    m.rotation.x = THREE.MathUtils.lerp(m.rotation.x, state.pointer.y * 0.5, 0.05);
    m.position.x = THREE.MathUtils.lerp(m.position.x, state.pointer.x * 0.35, 0.05);
  });
  return (
    <mesh ref={ref}>
      <torusKnotGeometry args={[1, 0.3, 160, 20]} />
      <meshStandardMaterial color="#B69A64" metalness={0.55} roughness={0.3} />
    </mesh>
  );
}

function Orbs() {
  const group = useRef<THREE.Group>(null);
  useFrame((_s, dt) => { if (group.current) group.current.rotation.z += dt * 0.12; });
  return (
    <group ref={group}>
      {[[2.1, 0.8, -0.5, 0.22], [-2.0, -0.9, -0.8, 0.3], [1.4, -1.5, 0.3, 0.16]].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[r, 24, 24]} />
          <meshStandardMaterial color="#E9E1D5" metalness={0.2} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

export default function Hero3D() {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 5], fov: 40 }} gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }} aria-hidden>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} />
      <directionalLight position={[-4, -2, -3]} intensity={0.9} color="#E9E1D5" />
      <Knot />
      <Orbs />
    </Canvas>
  );
}
