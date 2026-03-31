import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const fragmentShader = `
  uniform float time;
  uniform vec2 resolution;
  uniform float scroll;
  uniform vec2 mouse;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
    vec2 i = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
    m = m*m;
    m = m*m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 a0 = x - floor(x + 0.5);
    vec3 g = a0 * vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw));
    return 130.0 * dot(m, g);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    float aspect = resolution.x / resolution.y;
    uv.x *= aspect;

    // Scroll drives the entire field — UV shifts with scroll
    vec2 scrollOffset = vec2(scroll * 0.8, scroll * 2.0);
    vec2 flowUV = uv + scrollOffset;

    // Noise layers react strongly to scroll
    float n = snoise(flowUV * 0.8 + time * 0.08);
    float n2 = snoise(flowUV * 2.0 - time * 0.12);
    float n3 = snoise(uv * 1.5 + scroll * 4.0); // pure scroll-driven layer

    // Uppora brand: teal, gold, deep emerald
    vec3 teal = vec3(0.24, 0.61, 0.48);
    vec3 gold = vec3(0.91, 0.71, 0.30);
    vec3 emerald = vec3(0.11, 0.30, 0.24);

    // Color shifts with scroll — gold takes over deeper into page
    float colorPhase = scroll;
    vec3 color = mix(teal, gold, smoothstep(-0.2, 0.2, n) + colorPhase * 0.4);
    color = mix(color, emerald, smoothstep(0.3, 0.7, n2) * (1.0 - colorPhase * 0.5));

    // Thread density and angle change with scroll
    float threadFreq = 10.0 + scroll * 12.0;
    float threadAngle = scroll * 3.14159;
    vec2 rotUV = vec2(
      flowUV.x * cos(threadAngle) - flowUV.y * sin(threadAngle),
      flowUV.x * sin(threadAngle) + flowUV.y * cos(threadAngle)
    );

    float flow = sin(rotUV.y * threadFreq + n * 5.0);
    flow *= cos(rotUV.x * (3.0 + scroll * 5.0) + n2 * 2.0);

    // Third noise layer adds scroll-driven turbulence
    flow += n3 * 0.3 * scroll;

    float mask = smoothstep(0.12 - scroll * 0.04, 0.0, abs(flow));

    // Vignette loosens as you scroll
    float d = length(uv - vec2(0.5 * aspect, 0.5));
    float vigRadius = 0.2 + scroll * 0.6;
    float vig = smoothstep(1.5, vigRadius, d);

    // Mouse glow
    float mDist = length(uv - vec2(mouse.x * aspect, mouse.y));
    float mGlow = smoothstep(0.4, 0.0, mDist) * 0.3;

    // Overall brightness increases slightly with scroll
    float brightness = 1.0 + scroll * 0.3;

    gl_FragColor = vec4((color * mask * vig + color * mGlow) * brightness, 1.0);
  }
`;

const vertexShader = `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export default function Scene3D() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        scroll: { value: 0 },
        mouse: { value: new THREE.Vector2(0.5, 0.5) },
      },
      vertexShader,
      fragmentShader,
    });

    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    let scrollTarget = 0;
    let scrollCurrent = 0;
    const mouseTarget = new THREE.Vector2(0.5, 0.5);

    const onScroll = () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      scrollTarget = maxScroll > 0 ? window.scrollY / maxScroll : 0;
      const fill = document.getElementById('p-fill');
      if (fill) fill.style.height = `${scrollTarget * 100}%`;
    };

    const onMouseMove = (e: MouseEvent) => {
      mouseTarget.x = e.clientX / window.innerWidth;
      mouseTarget.y = 1.0 - e.clientY / window.innerHeight;
    };

    const onResize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      material.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('resize', onResize);

    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      material.uniforms.time.value += 0.01;
      scrollCurrent += (scrollTarget - scrollCurrent) * 0.08;
      material.uniforms.scroll.value = scrollCurrent;
      material.uniforms.mouse.value.lerp(mouseTarget, 0.1);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      container.removeChild(renderer.domElement);
    };
  }, []);

  return <div id="canvas-container" ref={containerRef} />;
}
