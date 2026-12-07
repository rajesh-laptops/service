/* eslint-disable */
// @ts-nocheck -- ported from the standalone brand-intro (Three.js r128 + GSAP 3).
// OFFLINE TOOL ONLY — not shipped to visitors. `render.mjs` uses it to pre-render the
// landing intro into small H.264 videos (public/intro/*.mp4), which every phone plays
// smoothly with hardware decoding (no WebGL, no three.js download, no lag).
/**
 * 3D laptop opening sequence for the landing page.
 * Dark "stealth" laptop: explodes into its components, spins, re-assembles and powers on.
 * Loaded on demand (dynamic import) so three/gsap never ship in the main bundle.
 */
import * as THREE from "three";
import { gsap } from "gsap";

export const SCENE_TITLES = [
  "Studio introduction",
  "Precision teardown",
  "Hardware showcase",
  "Reassembly",
  "Power on & diagnostics",
  "Welcome",
];

      class PrecisionSoundEngine {
        constructor() {
          this.ctx = null;
          this.enabled = false;
          this.activeNodes = [];
          this.lastCueKey = '';
        }

        initContext() {
          if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.ctx = new AudioCtx();
          }
          if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
        }

        setEnabled(flag) {
          this.enabled = Boolean(flag);
          if (this.enabled) {
            this.initContext();
            this.playSoftClick(880, 0.045);
          } else {
            this.stopAll();
          }
        }

        stopAll() {
          this.activeNodes.forEach((n) => {
            try { n.stop && n.stop(); } catch (_) {}
            try { n.disconnect && n.disconnect(); } catch (_) {}
          });
          this.activeNodes = [];
        }

        track(node) {
          this.activeNodes.push(node);
          if (this.activeNodes.length > 48) this.activeNodes.shift();
          return node;
        }

        playMechanicalWhoosh(duration = 0.7, startFreq = 180, endFreq = 620) {
          if (!this.enabled) return;
          this.initContext();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          const bufferSize = Math.floor(this.ctx.sampleRate * duration);
          const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * 0.22;
          }
          const src = this.track(this.ctx.createBufferSource());
          src.buffer = buffer;

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.Q.setValueAtTime(2.6, now);
          filter.frequency.setValueAtTime(startFreq, now);
          filter.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

          const gain = this.ctx.createGain();
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.09, now + duration * 0.25);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

          src.connect(filter);
          filter.connect(gain);
          gain.connect(this.ctx.destination);
          src.start(now);
          src.stop(now + duration);
        }

        playSoftClick(freq = 1250, dur = 0.055) {
          if (!this.enabled) return;
          this.initContext();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          const osc = this.track(this.ctx.createOscillator());
          const gain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.42, now + dur);

          gain.gain.setValueAtTime(0.065, now);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

          osc.connect(gain);
          gain.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + dur);
        }

        playScrewTicks(count = 5) {
          if (!this.enabled) return;
          this.initContext();
          if (!this.ctx) return;
          for (let i = 0; i < count; i++) {
            setTimeout(() => {
              if (this.enabled) this.playSoftClick(1700 + i * 110, 0.032);
            }, i * 75);
          }
        }

        playPrecisionSnap() {
          if (!this.enabled) return;
          this.playSoftClick(920, 0.05);
          setTimeout(() => {
            if (this.enabled) this.playSoftClick(1640, 0.035);
          }, 45);
        }

        playPowerOnChime() {
          if (!this.enabled) return;
          this.initContext();
          if (!this.ctx) return;
          const now = this.ctx.currentTime;
          // Subtle warm mechanical button click + clean studio startup harmonic chord
          this.playSoftClick(640, 0.04);
          const freqs = [261.63, 329.63, 392.0, 523.25, 659.25];
          freqs.forEach((f, idx) => {
            const osc = this.track(this.ctx.createOscillator());
            const gain = this.ctx.createGain();
            osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(f, now + 0.06 + idx * 0.035);

            gain.gain.setValueAtTime(0.0008, now + 0.06 + idx * 0.035);
            gain.gain.linearRampToValueAtTime(0.042 / (1 + idx * 0.18), now + 0.18 + idx * 0.035);
            gain.gain.exponentialRampToValueAtTime(0.0006, now + 1.55);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + 0.06 + idx * 0.035);
            osc.stop(now + 1.6);
          });
        }
      }

      const soundEngine = new PrecisionSoundEngine();

      /* =====================================================================
         2. PROCEDURAL HIGH-RES TEXTURES (Stealth Black, Dark PCB, Keyboard, LCD)
      ===================================================================== */
      function createBrushedMetalTexture() {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#242D3A';
        ctx.fillRect(0, 0, 512, 512);
        for (let y = 0; y < 512; y++) {
          const v = 35 + Math.floor((Math.random() - 0.5) * 10);
          ctx.fillStyle = `rgb(${v},${v + 5},${Math.min(90, v + 18)})`;
          ctx.fillRect(0, y, 512, 1);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        return tex;
      }

      function createLidBackTexture() {
        const c = document.createElement('canvas');
        c.width = 1024; c.height = 680;
        const ctx = c.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, 1024, 680);
        g.addColorStop(0, '#202A38');
        g.addColorStop(0.48, '#0B111B');
        g.addColorStop(1, '#26394B');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 1024, 680);
        // Subtle brushed lines
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        for (let y = 0; y < 680; y += 2) {
          ctx.fillRect(0, y, 1024, 1);
        }
        // Subtle CNC LAPTOPREFIX emblem
        ctx.save();
        ctx.translate(512, 340);
        ctx.strokeStyle = 'rgba(65, 190, 220, 0.38)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, -18, 44, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#B9D7E5';
        ctx.globalAlpha = 0.55;
        ctx.font = '800 32px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('L', 0, -17);
        ctx.font = '700 18px Inter, sans-serif';
        // No lid lettering: clean, unbranded premium product finish.
        ctx.restore();

        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        return tex;
      }

      function createMotherboardTexture() {
        const c = document.createElement('canvas');
        c.width = 1024; c.height = 640;
        const ctx = c.getContext('2d');
        // Deep matte engineering slate-blue/teal PCB
        ctx.fillStyle = '#07131F';
        ctx.fillRect(0, 0, 1024, 640);

        // Fine copper trace bus lines
        ctx.strokeStyle = 'rgba(36, 104, 145, 0.38)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 46; i++) {
          const x = 40 + (i * 21) % 940;
          const y = 30 + ((i * 37) % 560);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 65, y);
          ctx.lineTo(x + 90, y + 25);
          ctx.lineTo(x + 150, y + 25);
          ctx.stroke();
        }
        // Gold mounting pads & SMD components
        for (let i = 0; i < 120; i++) {
          const px = 30 + ((i * 83) % 964);
          const py = 25 + ((i * 53) % 590);
          ctx.fillStyle = i % 4 === 0 ? '#80633A' : (i % 2 === 0 ? '#35465A' : '#263747');
          ctx.fillRect(px, py, 6, 4);
        }
        // Silkscreen zones
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.strokeRect(240, 120, 160, 160); // CPU socket outline
        ctx.strokeRect(470, 120, 150, 150); // GPU outline
        ctx.strokeRect(680, 160, 220, 130); // RAM zone
        ctx.strokeRect(100, 380, 260, 90);  // NVMe zone
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '600 16px monospace';
        ctx.fillText('LR-MB-REV4.2', 42, 608);
        ctx.fillText('CPU_VRM', 255, 110);
        ctx.fillText('GPU_CORE', 485, 110);
        ctx.fillText('DDR5_CH_A/B', 690, 150);

        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        return tex;
      }

      // Dynamic LCD Startup Screen Canvas
      const lcdCanvas = document.createElement('canvas');
      lcdCanvas.width = 1024;
      lcdCanvas.height = 640;
      const lcdCtx = lcdCanvas.getContext('2d');
      const lcdTexture = new THREE.CanvasTexture(lcdCanvas);
      lcdTexture.encoding = THREE.sRGBEncoding;

      function drawLcdScreen(bootProgress) {
        const ctx = lcdCtx;
        const w = lcdCanvas.width;
        const h = lcdCanvas.height;

        if (bootProgress <= 0.01) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, w, h);
          lcdTexture.needsUpdate = true;
          return;
        }

        // Smooth fade from dark off-state to crisp light studio boot screen
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.globalAlpha = Math.min(1, bootProgress * 1.4);
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#FFFFFF');
        bg.addColorStop(1, '#F5F7FA');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Subtle blue top bar
        ctx.fillStyle = '#F47721';
        ctx.fillRect(0, 0, w, 6);

        if (bootProgress < 0.72) {
          // Stage A: Clean LAPTOPREFIX Startup Animation
          const p = Math.min(1, bootProgress / 0.72);
          ctx.save();
          ctx.translate(w / 2, h / 2 - 22);
          // Blue glowing ring
          ctx.strokeStyle = 'rgba(244, 119, 33, 0.16)';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.arc(0, 0, 56, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#F47721';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
          ctx.stroke();

          ctx.fillStyle = '#172033';
          ctx.font = '800 34px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('LR', 0, 2);
          ctx.restore();

          ctx.fillStyle = '#172033';
          ctx.font = '800 32px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('LAPTOPREFIX.IN', w / 2, h / 2 + 74);

          ctx.fillStyle = '#64748B';
          ctx.font = '500 18px Inter, sans-serif';
          ctx.fillText('Rajesh Laptop Repairs · Chip-Level Lab', w / 2, h / 2 + 108);

          // Progress track
          const barW = 280;
          ctx.fillStyle = '#E8EDF3';
          ctx.fillRect(w / 2 - barW / 2, h / 2 + 136, barW, 6);
          ctx.fillStyle = '#F47721';
          ctx.fillRect(w / 2 - barW / 2, h / 2 + 136, barW * p, 6);
        } else {
          // Stage B: Clean Website Hero Preview inside screen before camera zoom
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, 66);
          ctx.fillStyle = '#E8EDF3';
          ctx.fillRect(0, 66, w, 2);

          ctx.fillStyle = '#F47721';
          ctx.fillRect(48, 18, 32, 32);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 14px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('LR', 64, 39);

          ctx.textAlign = 'left';
          ctx.fillStyle = '#172033';
          ctx.font = '700 18px Inter, sans-serif';
          ctx.fillText('Rajesh Laptop Repairs', 94, 38);

          ctx.fillStyle = '#F47721';
          ctx.font = '700 14px Inter, sans-serif';
          ctx.fillText('LAPTOPREFIX.IN · KARIMNAGAR', 64, 145);

          ctx.fillStyle = '#172033';
          ctx.font = '800 44px Inter, sans-serif';
          ctx.fillText('Expert Laptop Repair Services.', 64, 210);
          ctx.fillStyle = '#F47721';
          ctx.fillText('Fast. Reliable. Professional.', 64, 265);

          ctx.fillStyle = '#475569';
          ctx.font = '400 20px Inter, sans-serif';
          ctx.fillText('Chip-level motherboard diagnostics, screen replacement & upgrades.', 64, 320);

          // Primary CTA pill
          ctx.fillStyle = '#F47721';
          ctx.fillRect(64, 360, 180, 48);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 16px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Book a Repair', 154, 390);
        }

        ctx.restore();
        lcdTexture.needsUpdate = true;
      }

      function createContactShadowTexture() {
        const c = document.createElement('canvas');
        c.width = 512; c.height = 512;
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(256, 256, 30, 256, 256, 240);
        g.addColorStop(0, 'rgba(23, 32, 51, 0.22)');
        g.addColorStop(0.55, 'rgba(23, 32, 51, 0.08)');
        g.addColorStop(1, 'rgba(23, 32, 51, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);
        return new THREE.CanvasTexture(c);
      }
      const SCENES_META = [
        { badge: 'Scene 01', title: 'Studio Introduction', start: 0 },
        { badge: 'Scene 02', title: '37-Component Precision Explosion', start: 2.3 },
        { badge: 'Scene 03', title: '360° Hardware Architecture Showcase', start: 6.0 },
        { badge: 'Scene 04', title: 'Logical Engineering Reassembly', start: 10.6 },
        { badge: 'Scene 05', title: 'System Power-On & Diagnostics', start: 15.2 },
        { badge: 'Scene 06', title: 'Entering Laptoprefix.in', start: 18.0 }
      ];

const animLib = gsap;
      function init3DExperience(container, labelsLayer, hooks) {

        const isMobile = window.innerWidth < 768;
        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          preserveDrawingBuffer: !!hooks.manual,
          alpha: true,
          powerPreference: 'high-performance'
        });
        renderer.setPixelRatio(hooks.pixelRatio || Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5));
        renderer.setSize(container.clientWidth, container.clientHeight);
        renderer.outputEncoding = THREE.sRGBEncoding;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.0;
        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        scene.background = null;

        // Procedural Studio Softbox Environment Map (photorealistic metallic reflections)
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0xf6f8fc);

        const softboxMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const blueRimMat = new THREE.MeshBasicMaterial({ color: 0x304b69 });
        const topBox = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), softboxMat);
        topBox.position.set(0, 8, 0);
        topBox.rotation.x = Math.PI / 2;
        envScene.add(topBox);

        const leftBox = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), softboxMat);
        leftBox.position.set(-9, 3, 4);
        leftBox.rotation.y = Math.PI / 2.6;
        envScene.add(leftBox);

        const rightBlueBox = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), blueRimMat);
        rightBlueBox.position.set(9, 2, -4);
        rightBlueBox.rotation.y = -Math.PI / 2.4;
        envScene.add(rightBlueBox);

        const envRT = pmrem.fromScene(envScene, 0.04);
        scene.environment = envRT.texture;

        // Camera
        const camera = new THREE.PerspectiveCamera(
          isMobile ? 46 : 36,
          container.clientWidth / Math.max(1, container.clientHeight),
          0.08,
          100
        );
        camera.position.set(0, 1.85, 6.2);

        // Soft Studio Lighting + Subtle Blue Ambient Fill
        const hemiLight = new THREE.HemisphereLight(0xeaf2ff, 0x5a6478, 0.72);
        scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
        keyLight.position.set(4.5, 7.5, 5.5);
        scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xcbdcff, 0.82);
        fillLight.position.set(-5.5, 3.5, 4.0);
        scene.add(fillLight);

        const blueRimLight = new THREE.PointLight(0x367da8, 0.58, 16);
        blueRimLight.position.set(3.8, 2.2, -4.2);
        scene.add(blueRimLight);

        // Soft Natural Contact Shadow underneath
        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(5.6, 4.4),
          new THREE.MeshBasicMaterial({
            map: createContactShadowTexture(),
            transparent: true,
            opacity: 0.72,
            depthWrite: false
          })
        );
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = -0.82;
        scene.add(shadowPlane);

        // Shared Photorealistic Materials — stealth-black chassis with differentiated midnight, deep-teal, navy, gunmetal and muted bronze hardware finishes
        const brushedTex = createBrushedMetalTexture();
        const matSilverAlu = new THREE.MeshStandardMaterial({
          color: 0x090d14,
          map: brushedTex,
          metalness: 0.86,
          roughness: 0.34
        });
        const matSilverDark = new THREE.MeshStandardMaterial({
          color: 0x111925,
          metalness: 0.82,
          roughness: 0.38
        });
        const matAnodizedBlack = new THREE.MeshStandardMaterial({
          color: 0x070a10,
          metalness: 0.58,
          roughness: 0.38
        });
        const matMatteDark = new THREE.MeshStandardMaterial({
          color: 0x0c121c,
          metalness: 0.28,
          roughness: 0.78
        });
        const matSteel = new THREE.MeshStandardMaterial({
          color: 0x35475d,
          metalness: 0.86,
          roughness: 0.32
        });
        const matCopper = new THREE.MeshStandardMaterial({
          color: 0x583522,
          metalness: 0.88,
          roughness: 0.32
        });
        const matGold = new THREE.MeshStandardMaterial({
          color: 0x70552f,
          metalness: 0.88,
          roughness: 0.3
        });
        const matPCB = new THREE.MeshStandardMaterial({
          map: createMotherboardTexture(),
          color: 0x061b1b,
          metalness: 0.38,
          roughness: 0.48
        });
        const matSilicon = new THREE.MeshStandardMaterial({
          color: 0x202b3b,
          metalness: 0.88,
          roughness: 0.14
        });
        const matGlass = new THREE.MeshPhysicalMaterial({
          color: 0x111b2a,
          metalness: 0.05,
          roughness: 0.06,
          transparent: true,
          opacity: 0.24,
          reflectivity: 0.9
        });
        const matMembrane = new THREE.MeshStandardMaterial({
          color: 0x101a28,
          metalness: 0.05,
          roughness: 0.35,
          transparent: true,
          opacity: 0.62
        });
        const matRibbon = new THREE.MeshStandardMaterial({
          color: 0x65402f,
          metalness: 0.45,
          roughness: 0.4
        });
        const matWhiteRibbon = new THREE.MeshStandardMaterial({
          color: 0x202c3c,
          metalness: 0.18,
          roughness: 0.5
        });
        const matRubber = new THREE.MeshStandardMaterial({
          color: 0x171f2c,
          metalness: 0.08,
          roughness: 0.92
        });
        const matKeycap = new THREE.MeshStandardMaterial({
          color: 0x171e2b,
          emissive: new THREE.Color(0x10263d),
          emissiveIntensity: 0.22,
          metalness: 0.24,
          roughness: 0.42
        });
        const matPowerLed = new THREE.MeshStandardMaterial({
          color: 0x344d68,
          emissive: new THREE.Color(0x12334c),
          emissiveIntensity: 0,
          metalness: 0.4,
          roughness: 0.2
        });
        const matLcd = new THREE.MeshStandardMaterial({
          map: lcdTexture,
          emissiveMap: lcdTexture,
          emissive: new THREE.Color(0xffffff),
          emissiveIntensity: 0,
          roughness: 0.18,
          metalness: 0.05
        });

        drawLcdScreen(0);

        // Root Laptop Group
        const laptopRoot = new THREE.Group();
        scene.add(laptopRoot);

        // Registry of all 37 components for clean animation & audit
        const parts = {};
        function registerPart(key, label, mesh, explodedPos, explodedRot = [0, 0, 0]) {
          mesh.userData = {
            key,
            label,
            aPos: mesh.position.clone(),
            ePos: new THREE.Vector3(explodedPos[0], explodedPos[1], explodedPos[2]),
            aRot: mesh.rotation.clone(),
            eRot: new THREE.Euler(explodedRot[0], explodedRot[1], explodedRot[2])
          };
          parts[key] = mesh;
          return mesh;
        }

        /* -----------------------------------------------------------------
           DISPLAY ASSEMBLY (Components 1 – 7)
           Hinge Pivot at rear top edge of base: (0, 0.08, -1.02)
        ----------------------------------------------------------------- */
        const displayPivot = new THREE.Group();
        displayPivot.position.set(0, 0.08, -1.02);
        // Start slightly closed in Scene 1, opens in Scene 2, hero angle in Scene 5
        displayPivot.rotation.x = Math.PI / 2 - 0.18;
        laptopRoot.add(displayPivot);

        // 1. LCD display panel
        const lcdPanel = new THREE.Mesh(new THREE.BoxGeometry(2.96, 1.84, 0.02), matLcd);
        lcdPanel.position.set(0, 1.04, 0.01);
        displayPivot.add(registerPart('lcdPanel', 'LCD Display Panel', lcdPanel, [0, 1.38, 0.16]));

        // 2. Display glass
        const displayGlass = new THREE.Mesh(new THREE.BoxGeometry(3.04, 1.94, 0.012), matGlass);
        displayGlass.position.set(0, 1.04, 0.036);
        displayPivot.add(registerPart('displayGlass', 'Display Glass', displayGlass, [0, 1.56, 0.52]));

        // 3. Display bezel (hollow 4-bar frame)
        const bezelGroup = new THREE.Group();
        const bTop = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.11, 0.018), matAnodizedBlack);
        bTop.position.set(0, 1.97, 0);
        const bBot = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.14, 0.018), matAnodizedBlack);
        bBot.position.set(0, 0.09, 0);
        const bLeft = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.88, 0.018), matAnodizedBlack);
        bLeft.position.set(-1.515, 1.04, 0);
        const bRight = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.88, 0.018), matAnodizedBlack);
        bRight.position.set(1.515, 1.04, 0);
        bezelGroup.add(bTop, bBot, bLeft, bRight);
        bezelGroup.position.set(0, 0, 0.025);
        displayPivot.add(registerPart('displayBezel', 'Display Bezel', bezelGroup, [0, 1.46, 0.34]));

        // 4. Display back cover (Black Anodized Lid with Precision Finish)
        const lidBackMat = new THREE.MeshStandardMaterial({
          color: 0x070a10,
          map: createLidBackTexture(),
          metalness: 0.9,
          roughness: 0.25
        });
        const backCover = new THREE.Mesh(new THREE.BoxGeometry(3.16, 2.04, 0.032), [
          matSilverAlu, matSilverAlu, matSilverAlu, matSilverAlu, matSilverAlu, lidBackMat
        ]);
        backCover.position.set(0, 1.04, -0.022);
        displayPivot.add(registerPart('displayBackCover', 'Aluminium Back Cover', backCover, [0, 1.32, -0.44]));

        // 5. Display hinges (Left & Right precision steel barrels)
        const hingesGroup = new THREE.Group();
        [-0.95, 0.95].forEach((hx) => {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.42, 20), matSteel);
          barrel.rotation.z = Math.PI / 2;
          barrel.position.set(hx, 0.02, 0);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.024), matSteel);
          arm.position.set(hx + (hx < 0 ? -0.14 : 0.14), 0.16, -0.005);
          hingesGroup.add(barrel, arm);
        });
        hingesGroup.position.set(0, 0, 0);
        displayPivot.add(registerPart('displayHinges', 'Display Hinges', hingesGroup, [0, 0.38, -0.18]));

        // 6. Webcam module
        const webcamGroup = new THREE.Group();
        const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.022), matMatteDark);
        const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.026, 16), matSilicon);
        camLens.rotation.x = Math.PI / 2;
        const camLed = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), new THREE.MeshBasicMaterial({ color: 0x2563eb }));
        camLed.position.set(0.05, 0, 0.012);
        webcamGroup.add(camBody, camLens, camLed);
        webcamGroup.position.set(0, 1.97, 0.018);
        displayPivot.add(registerPart('webcam', 'HD Webcam Module', webcamGroup, [0, 2.48, 0.28]));

        // 7. Display cables (eDP flex + Wi-Fi coax)
        const dispCableGroup = new THREE.Group();
        const edpCable = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.008), matRibbon);
        edpCable.position.set(-0.32, 0.26, -0.006);
        const coaxCable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 8), matAnodizedBlack);
        coaxCable.position.set(0.32, 0.28, -0.006);
        dispCableGroup.add(edpCable, coaxCable);
        dispCableGroup.position.set(0, 0, 0);
        displayPivot.add(registerPart('displayCables', 'eDP Display Cables', dispCableGroup, [0, 0.62, -0.24]));

        /* -----------------------------------------------------------------
           KEYBOARD ASSEMBLY (Components 8 – 14)
        ----------------------------------------------------------------- */
        // 8. Keyboard keys (Instanced scissor-switch keycap matrix)
        const keyCols = 14, keyRows = 5;
        const totalKeys = keyCols * keyRows;
        const keyGeom = new THREE.BoxGeometry(0.155, 0.022, 0.135);
        const keyboardKeys = new THREE.InstancedMesh(keyGeom, matKeycap, totalKeys);
        const dummy = new THREE.Object3D();
        let kIdx = 0;
        for (let r = 0; r < keyRows; r++) {
          for (let c = 0; c < keyCols; c++) {
            const kx = -1.18 + c * 0.181;
            const kz = -0.66 + r * 0.168;
            dummy.position.set(kx, 0, kz);
            // Make spacebar slightly wider
            if (r === 4 && c >= 4 && c <= 8) {
              dummy.scale.set(c === 6 ? 4.4 : 0.001, 1, 1);
            } else {
              dummy.scale.set(1, 1, 1);
            }
            dummy.updateMatrix();
            keyboardKeys.setMatrixAt(kIdx++, dummy.matrix);
          }
        }
        keyboardKeys.instanceMatrix.needsUpdate = true;
        keyboardKeys.position.set(0, 0.088, 0.02);
        laptopRoot.add(registerPart('keyboardKeys', 'Backlit Keyboard Keys', keyboardKeys, [0, 1.18, 0.14]));

        // 9. Keyboard membrane
        const keyboardMembrane = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.008, 0.88), matMembrane);
        keyboardMembrane.position.set(0, 0.072, -0.30);
        laptopRoot.add(registerPart('keyboardMembrane', 'Keyboard Membrane', keyboardMembrane, [0, 0.96, 0.08]));

        // 10. Keyboard frame
        const keyboardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.014, 0.92), matSilverDark);
        keyboardFrame.position.set(0, 0.062, -0.30);
        laptopRoot.add(registerPart('keyboardFrame', 'Keyboard Frame', keyboardFrame, [0, 0.78, 0.04]));

        // 11. Trackpad
        const trackpadGroup = new THREE.Group();
        const tpSurface = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.016, 0.64), matSilverAlu);
        const tpTrim = new THREE.Mesh(new THREE.BoxGeometry(1.07, 0.012, 0.67), matSteel);
        tpTrim.position.y = -0.003;
        trackpadGroup.add(tpSurface, tpTrim);
        trackpadGroup.position.set(0, 0.074, 0.62);
        laptopRoot.add(registerPart('trackpad', 'Glass Trackpad', trackpadGroup, [0, 0.82, 0.98]));

        // 12. Trackpad cable
        const trackpadCable = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.006, 0.42), matWhiteRibbon);
        trackpadCable.position.set(0, 0.048, 0.34);
        laptopRoot.add(registerPart('trackpadCable', 'Trackpad FFC Cable', trackpadCable, [0, 0.44, 0.62]));

        // 13. Palm rest (CNC unibody top deck)
        const palmRest = new THREE.Mesh(new THREE.BoxGeometry(3.16, 0.026, 2.08), matSilverAlu);
        palmRest.position.set(0, 0.056, 0);
        laptopRoot.add(registerPart('palmRest', 'Aluminium Palm Rest', palmRest, [0, 0.58, 0.16]));

        // 14. Power button (with #2563EB LED ring)
        const powerBtnGroup = new THREE.Group();
        const pwrRing = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.011, 12, 24), matPowerLed);
        pwrRing.rotation.x = Math.PI / 2;
        const pwrCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 20), matSilverDark);
        powerBtnGroup.add(pwrRing, pwrCap);
        powerBtnGroup.position.set(1.26, 0.082, -0.78);
        laptopRoot.add(registerPart('powerButton', 'Power Button', powerBtnGroup, [1.56, 1.04, -0.68]));

        /* -----------------------------------------------------------------
           INTERNAL HARDWARE (Components 15 – 25)
        ----------------------------------------------------------------- */
        // 15. Motherboard
        const motherboard = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.024, 1.12), matPCB);
        motherboard.position.set(0, 0.004, -0.34);
        laptopRoot.add(registerPart('motherboard', 'Chip-Level Motherboard', motherboard, [0, 0.08, -0.18]));

        // 16. CPU (Substrate + Silicon Die)
        const cpuGroup = new THREE.Group();
        const cpuSub = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.016, 0.38), new THREE.MeshStandardMaterial({ color: 0x102b2a, metalness: 0.48, roughness: 0.38 }));
        const cpuDie = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.18), matSilicon);
        cpuDie.position.y = 0.014;
        cpuGroup.add(cpuSub, cpuDie);
        cpuGroup.position.set(-0.46, 0.024, -0.38);
        laptopRoot.add(registerPart('cpu', 'Multi-Core CPU', cpuGroup, [-0.66, 0.36, -0.26]));

        // 17. GPU (Discrete Graphics + VRAM)
        const gpuGroup = new THREE.Group();
        const gpuSub = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.016, 0.36), new THREE.MeshStandardMaterial({ color: 0x17233a, metalness: 0.52, roughness: 0.38 }));
        const gpuDie = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.2), matSilicon);
        gpuDie.position.y = 0.014;
        gpuGroup.add(gpuSub, gpuDie);
        gpuGroup.position.set(0.18, 0.024, -0.38);
        laptopRoot.add(registerPart('gpu', 'Dedicated GPU', gpuGroup, [0.24, 0.38, -0.22]));

        // 18. RAM modules (Dual DDR5 SO-DIMM sticks)
        const ramGroup = new THREE.Group();
        const ramPcbMat = new THREE.MeshStandardMaterial({ color: 0x08201f, metalness: 0.48, roughness: 0.4 });
        const ramAccentMat = new THREE.MeshStandardMaterial({ color: 0x24475a, metalness: 0.72, roughness: 0.28, emissive: 0x071a25, emissiveIntensity: 0.28 });
        const ramChipMat = new THREE.MeshStandardMaterial({ color: 0x202a38, metalness: 0.42, roughness: 0.34 });
        const ramLabelMat = new THREE.MeshStandardMaterial({ color: 0x3a4b60, metalness: 0.68, roughness: 0.32 });
        [-0.08, 0.08].forEach((rz) => {
          const stick = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.014, 0.14), ramPcbMat);
          stick.position.set(0, 0, rz);
          const heatSpreader = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.009, 0.105), matAnodizedBlack);
          heatSpreader.position.set(0, 0.012, rz);
          const ramEdge = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.003, 0.008), ramAccentMat);
          ramEdge.position.set(0, 0.018, rz + 0.049);
          ramGroup.add(stick, heatSpreader, ramEdge);
          [-0.22, -0.075, 0.075, 0.22].forEach((cx) => {
            const chip = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.012, 0.065), ramChipMat);
            chip.position.set(cx, 0.02, rz);
            ramGroup.add(chip);
          });
          const label = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.002, 0.028), ramLabelMat);
          label.position.set(0, 0.018, rz);
          ramGroup.add(label);
          const goldPins = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.008, 0.018), matGold);
          goldPins.position.set(0, -0.009, rz - 0.069);
          ramGroup.add(goldPins);
          for (let pin = 0; pin < 24; pin++) {
            const contact = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.009, 0.018), matGold);
            contact.position.set(-0.30 + pin * 0.026, -0.009, rz - 0.071);
            ramGroup.add(contact);
          }
        });
        ramGroup.position.set(0.88, 0.028, -0.26);
        laptopRoot.add(registerPart('ramModules', 'DDR5 RAM Modules', ramGroup, [1.46, 0.44, -0.08], [0, 0.08, 0.12]));

        // 19. SSD (M.2 2280 NVMe)
        const ssdGroup = new THREE.Group();
        const ssdBoard = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.014, 0.2), new THREE.MeshStandardMaterial({ color: 0x101d30, metalness: 0.58, roughness: 0.34 }));
        const ssdChip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.14), matMatteDark);
        ssdChip.position.set(-0.14, 0.008, 0);
        const ssdNand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.12), new THREE.MeshStandardMaterial({ color: 0x202a39, metalness: 0.42, roughness: 0.3 }));
        ssdNand.position.set(0.12, 0.008, 0);
        const ssdController = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.08), matSilicon);
        ssdController.position.set(-0.30, 0.012, 0);
        const ssdPins = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.016, 0.18), matGold);
        ssdPins.position.set(0.36, 0, 0);
        ssdGroup.add(ssdBoard, ssdChip, ssdNand, ssdController, ssdPins);
        ssdGroup.position.set(-0.88, 0.026, 0.04);
        laptopRoot.add(registerPart('ssd', 'NVMe M.2 SSD', ssdGroup, [-1.52, 0.34, 0.24], [0, -0.08, -0.1]));

        // 20. Wi-Fi card (M.2 2230)
        const wifiCard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.28), matSteel);
        wifiCard.position.set(-1.12, 0.024, -0.58);
        laptopRoot.add(registerPart('wifiCard', 'Wi-Fi 6E Card', wifiCard, [-1.62, 0.42, -0.68]));

        // 21. CMOS battery (CR2032 coin cell)
        const cmosGroup = new THREE.Group();
        const cmosCell = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.022, 24), matSteel);
        const cmosRing = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.016, 24), matMatteDark);
        cmosRing.position.y = -0.005;
        cmosGroup.add(cmosCell, cmosRing);
        cmosGroup.position.set(0.96, 0.024, -0.66);
        laptopRoot.add(registerPart('cmosBattery', 'CMOS Battery', cmosGroup, [1.56, 0.36, -0.78]));

        // 22. Cooling fan (Blower housing + spinning impeller blades)
        const fanGroup = new THREE.Group();
        const fanHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.056, 28, 1, true), matAnodizedBlack);
        const fanBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.01, 28), matMatteDark);
        fanBase.position.y = -0.024;
        const fanRotor = new THREE.Group();
        const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 28), matSteel);
        const fanHubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.043, 28), matAnodizedBlack);
        const fanHubRing = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.009, 8, 32), matSteel);
        const fanAccentRing = new THREE.Mesh(new THREE.TorusGeometry(0.071, 0.004, 6, 28), ramAccentMat);
        fanHubRing.rotation.x = Math.PI / 2;
        fanAccentRing.rotation.x = Math.PI / 2;
        fanRotor.add(fanHub, fanHubCap, fanHubRing, fanAccentRing);
        const bladeMat = new THREE.MeshStandardMaterial({ color: 0x202b3b, metalness: 0.76, roughness: 0.29, side: THREE.DoubleSide });
        for (let b = 0; b < 13; b++) {
          const bladeShape = new THREE.Shape();
          bladeShape.moveTo(0.075, -0.018);
          bladeShape.quadraticCurveTo(0.18, -0.055, 0.285, 0.012);
          bladeShape.quadraticCurveTo(0.225, 0.035, 0.13, 0.045);
          bladeShape.quadraticCurveTo(0.095, 0.035, 0.075, -0.018);
          const bladeGeo = new THREE.ShapeGeometry(bladeShape, 8);
          const blade = new THREE.Mesh(bladeGeo, bladeMat);
          blade.rotation.x = -Math.PI / 2;
          blade.rotation.y = (b / 13) * Math.PI * 2;
          blade.position.y = 0.008;
          fanRotor.add(blade);
        }
        for (let screw = 0; screw < 4; screw++) {
          const a = screw * Math.PI / 2;
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 12), matSteel);
          bolt.position.set(Math.cos(a) * 0.275, 0.032, Math.sin(a) * 0.275);
          fanGroup.add(bolt);
        }
        fanGroup.add(fanHousing, fanBase, fanRotor);
        fanGroup.position.set(-0.98, 0.022, -0.72);
        laptopRoot.add(registerPart('coolingFan', 'Radial Cooling Fan', fanGroup, [-1.42, 0.12, -1.16]));

        // 23. Heat sink (Copper/aluminium exhaust fin stack)
        const heatsinkGroup = new THREE.Group();
        for (let f = 0; f < 14; f++) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.054, 0.14), matCopper);
          fin.position.set(-0.46 + f * 0.07, 0, 0);
          heatsinkGroup.add(fin);
        }
        heatsinkGroup.position.set(-0.18, 0.024, -0.92);
        laptopRoot.add(registerPart('heatSink', 'Copper Heat Sink', heatsinkGroup, [-0.18, 0.56, -1.24]));

        // 24. Heat pipes (Dual flattened brushed copper thermal pipes)
        const heatPipesGroup = new THREE.Group();
        const pipe1 = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.022, 0.068), matCopper);
        pipe1.position.set(-0.22, 0, -0.04);
        const pipe2 = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.022, 0.056), matCopper);
        pipe2.position.set(-0.34, 0.004, 0.06);
        const pipeBridge = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.022, 0.44), matCopper);
        pipeBridge.position.set(-0.76, 0, -0.22);
        heatPipesGroup.add(pipe1, pipe2, pipeBridge);
        heatPipesGroup.position.set(0.04, 0.046, -0.44);
        laptopRoot.add(registerPart('heatPipes', 'Copper Heat Pipes', heatPipesGroup, [-0.12, 0.64, -0.68]));

        // 25. Thermal module (Cold-plate retention brackets)
        const thermalGroup = new THREE.Group();
        const cpuPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.016, 0.42), matCopper);
        cpuPlate.position.set(-0.46, 0, 0);
        const gpuPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.016, 0.38), matCopper);
        gpuPlate.position.set(0.18, 0, 0);
        thermalGroup.add(cpuPlate, gpuPlate);
        thermalGroup.position.set(0, 0.042, -0.38);
        laptopRoot.add(registerPart('thermalModule', 'Thermal Cold-Plate', thermalGroup, [-0.08, 0.52, -0.44]));

        /* -----------------------------------------------------------------
           POWER AND CONNECTIVITY (Components 26 – 33)
        ----------------------------------------------------------------- */
        // 26. Main battery (Multi-cell Li-Po)
        const batteryGroup = new THREE.Group();
        [-0.78, 0, 0.78].forEach((bx) => {
          const cell = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.054, 0.68), matMatteDark);
          cell.position.set(bx, 0, 0);
          batteryGroup.add(cell);
        });
        const battStripe = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.058, 0.08), new THREE.MeshStandardMaterial({ color: 0x14243a, metalness: 0.28, roughness: 0.48 }));
        batteryGroup.add(battStripe);
        batteryGroup.position.set(0, -0.012, 0.56);
        laptopRoot.add(registerPart('mainBattery', 'Li-Po Main Battery', batteryGroup, [0, -0.58, 0.68]));

        // 27. Speakers (L & R acoustic chamber modules)
        const speakersGroup = new THREE.Group();
        [-1.34, 1.34].forEach((sx) => {
          const spk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.048, 0.64), matAnodizedBlack);
          spk.position.set(sx, 0, 0);
          speakersGroup.add(spk);
        });
        speakersGroup.position.set(0, -0.01, 0.58);
        laptopRoot.add(registerPart('speakers', 'Stereo Speakers', speakersGroup, [0, -0.42, 0.96]));

        // 28. Charging connector (DC-in / USB-C PD)
        const chargingPort = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.036, 0.14), matSteel);
        chargingPort.position.set(-1.46, 0.012, -0.78);
        laptopRoot.add(registerPart('chargingConnector', 'USB-C PD / DC Jack', chargingPort, [-1.96, -0.04, -0.78]));

        // 29. USB ports (Left & Right shielded USB ports)
        const usbGroup = new THREE.Group();
        const usbL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.038, 0.16), matSteel);
        usbL.position.set(-1.46, 0, -0.42);
        const usbR1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.038, 0.16), matSteel);
        usbR1.position.set(1.46, 0, -0.42);
        const usbR2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.038, 0.16), matSteel);
        usbR2.position.set(1.46, 0, -0.18);
        usbGroup.add(usbL, usbR1, usbR2);
        usbGroup.position.set(0, 0.012, 0);
        laptopRoot.add(registerPart('usbPorts', 'USB-A / USB-C Ports', usbGroup, [0.36, -0.12, -0.34]));

        // 30. HDMI port
        const hdmiPort = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.034, 0.18), matSteel);
        hdmiPort.position.set(-1.46, 0.012, -0.16);
        laptopRoot.add(registerPart('hdmiPort', 'HDMI Port', hdmiPort, [-1.96, -0.08, -0.16]));

        // 31. Audio jack (3.5mm combo)
        const audioJack = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 14), matAnodizedBlack);
        audioJack.rotation.z = Math.PI / 2;
        audioJack.position.set(1.46, 0.012, 0.06);
        laptopRoot.add(registerPart('audioJack', '3.5mm Audio Jack', audioJack, [1.96, -0.08, 0.06]));

        // 32. Ribbon cables (Internal Kapton interconnects)
        const ribbonGroup = new THREE.Group();
        const rib1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.006, 0.08), matRibbon);
        rib1.position.set(-0.36, 0, 0.16);
        const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.006, 0.07), matRibbon);
        rib2.position.set(0.44, 0, 0.18);
        ribbonGroup.add(rib1, rib2);
        ribbonGroup.position.set(0, 0.028, 0);
        laptopRoot.add(registerPart('ribbonCables', 'Internal Ribbon Cables', ribbonGroup, [0, -0.22, 0.32]));

        // 33. Internal connectors (Battery & board-to-board headers)
        const connectorsGroup = new THREE.Group();
        [[-0.28, 0.24], [0.28, 0.24], [0.64, -0.68]].forEach(([cx, cz]) => {
          const con = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.06), matWhiteRibbon);
          con.position.set(cx, 0, cz);
          connectorsGroup.add(con);
        });
        connectorsGroup.position.set(0, 0.018, 0);
        laptopRoot.add(registerPart('internalConnectors', 'Board Connectors', connectorsGroup, [0.24, -0.18, 0.12]));

        /* -----------------------------------------------------------------
           EXTERNAL BODY (Components 34 – 37)
        ----------------------------------------------------------------- */
        // 34. Upper casing (CNC aluminium perimeter rim)
        const upperCasing = new THREE.Group();
        const uFront = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.052, 0.04), matSilverAlu);
        uFront.position.set(0, 0, 1.04);
        const uBack = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.052, 0.04), matSilverAlu);
        uBack.position.set(0, 0, -1.04);
        const uLeft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.052, 2.08), matSilverAlu);
        uLeft.position.set(-1.57, 0, 0);
        const uRight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.052, 2.08), matSilverAlu);
        uRight.position.set(1.57, 0, 0);
        upperCasing.add(uFront, uBack, uLeft, uRight);
        upperCasing.position.set(0, 0.028, 0);
        laptopRoot.add(registerPart('upperCasing', 'Unibody Upper Casing', upperCasing, [0, 0.34, 0.06]));

        // 35. Bottom casing (Tapered aluminium base plate)
        const bottomCasing = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.028, 2.04), matSilverAlu);
        bottomCasing.position.set(0, -0.052, 0);
        laptopRoot.add(registerPart('bottomCasing', 'Aluminium Bottom Casing', bottomCasing, [0, -0.96, -0.04]));

        // 36. Screws (InstancedMesh of 10 Torx T5 titanium screws)
        const screwCoords = [
          [-1.42, -0.92], [-0.48, -0.92], [0.48, -0.92], [1.42, -0.92],
          [-1.42, 0.0], [1.42, 0.0],
          [-1.42, 0.92], [-0.48, 0.92], [0.48, 0.92], [1.42, 0.92]
        ];
        const screwGeom = new THREE.CylinderGeometry(0.024, 0.016, 0.052, 12);
        const screwsInstanced = new THREE.InstancedMesh(screwGeom, matSteel, screwCoords.length);
        const screwState = { offset: 0, spin: 0 };

        function updateScrews() {
          const d = new THREE.Object3D();
          screwCoords.forEach(([sx, sz], i) => {
            const spread = 1 + screwState.offset * 0.14;
            d.position.set(sx * spread, -0.072 - screwState.offset * 1.18, sz * spread);
            d.rotation.set(0, screwState.spin, 0);
            d.updateMatrix();
            screwsInstanced.setMatrixAt(i, d.matrix);
          });
          screwsInstanced.instanceMatrix.needsUpdate = true;
        }
        updateScrews();
        laptopRoot.add(screwsInstanced);
        parts.screws = screwsInstanced;

        // 37. Rubber feet (4 anti-slip elastomer pads)
        const feetGroup = new THREE.Group();
        [[-1.24, -0.82], [1.24, -0.82], [-1.24, 0.82], [1.24, 0.82]].forEach(([fx, fz]) => {
          const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.018, 20), matRubber);
          foot.position.set(fx, 0, fz);
          feetGroup.add(foot);
        });
        feetGroup.position.set(0, -0.072, 0);
        laptopRoot.add(registerPart('rubberFeet', 'Anti-Slip Rubber Feet', feetGroup, [0, -1.28, -0.04]));

        /* -----------------------------------------------------------------
           3D PROJECTED CALLOUT LABELS (Scene 3 — 360° Showcase)
        ----------------------------------------------------------------- */
                // Dark "stealth graphite" finish: tame studio reflections so the chassis,
        // keyboard and hardware read as deep black/graphite rather than silver.
        const darkened = new Set();
        laptopRoot.traverse((obj) => {
          const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
          mats.forEach((m) => {
            if (darkened.has(m) || !('envMapIntensity' in m)) return;
            darkened.add(m);
            if (m === matLcd || m === matPowerLed) return;
            m.envMapIntensity = m.metalness > 0.5 ? 0.32 : 0.5;
            if (m.color && !m.map) m.color.multiplyScalar(0.7);
          });
        });
        matKeycap.color.setHex(0x0d1119);
        matKeycap.emissive.setHex(0x3a1a06);
        matKeycap.emissiveIntensity = 0.16;
        matKeycap.envMapIntensity = 0.18;
        matPowerLed.emissive.setHex(0xf47721);

        labelsLayer.innerHTML = '';
        const trackedLabels = [
          { part: lcdPanel, text: 'LCD Display Panel' },
          { part: keyboardKeys, text: 'Backlit Keyboard' },
          { part: motherboard, text: 'Chip-Level Motherboard' },
          { part: cpuGroup, text: 'CPU & GPU Silicon' },
          { part: ramGroup, text: 'DDR5 RAM' },
          { part: ssdGroup, text: 'NVMe SSD' },
          { part: heatPipesGroup, text: 'Copper Heat Pipes' },
          { part: fanGroup, text: 'Cooling Fan' },
          { part: batteryGroup, text: 'Li-Po Battery' },
          { part: bottomCasing, text: 'Aluminium Chassis' }
        ].map((item) => {
          const el = document.createElement('div');
          el.className = 'callout-label';
          el.innerHTML = `<span class="callout-dot"></span><span>${item.text}</span>`;
          labelsLayer.appendChild(el);
          return { ...item, el };
        });

        const labelState = { opacity: 0 };
        const projVec = new THREE.Vector3();

        function updateCalloutLabels() {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const show = labelState.opacity > 0.02;
          trackedLabels.forEach((item, idx) => {
            if (!show || (isMobile && idx % 2 === 1)) {
              item.el.style.opacity = '0';
              return;
            }
            item.part.getWorldPosition(projVec);
            projVec.project(camera);
            if (projVec.z > 1) {
              item.el.style.opacity = '0';
              return;
            }
            const x = (projVec.x * 0.5 + 0.5) * w;
            const y = (-projVec.y * 0.5 + 0.5) * h;
            item.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
            item.el.style.opacity = String(labelState.opacity);
          });
        }

        /* -----------------------------------------------------------------
           CAMERA & ANIMATION STATE
        ----------------------------------------------------------------- */
        const camRig = {
          angle: 0.42,
          radius: isMobile ? 7.2 : 5.7,
          height: 1.55,
          lookY: 0.25,
          lookZ: 0.0,
          zoomMode: 0,
          screenBoot: 0,
          fanSpinSpeed: 0
        };


        // Helper to animate a registered part to exploded (1) or assembled (0)
        function animPart(tl, key, toExploded, dur, posTime, ease = 'power3.inOut') {
          const m = parts[key];
          if (!m || !m.userData) return;
          const targetP = toExploded ? m.userData.ePos : m.userData.aPos;
          const targetR = toExploded ? m.userData.eRot : m.userData.aRot;
          tl.to(m.position, { x: targetP.x, y: targetP.y, z: targetP.z, duration: dur, ease }, posTime);
          tl.to(m.rotation, { x: targetR.x, y: targetR.y, z: targetR.z, duration: dur, ease }, posTime);
        }

        /* -----------------------------------------------------------------
           6-SCENE GSAP MASTER TIMELINE
        ----------------------------------------------------------------- */
        const masterTL = animLib.timeline({
          paused: hooks.startPaused === true,
          onUpdate: () => {
            const prog = masterTL.progress();
            hooks.onProgress && hooks.onProgress(prog);

            const t = masterTL.time();
            let activeIdx = 0;
            for (let i = SCENES_META.length - 1; i >= 0; i--) {
              if (t >= SCENES_META[i].start - 0.05) {
                activeIdx = i;
                break;
              }
            }
            hooks.onScene && hooks.onScene(activeIdx);
          },
          onComplete: () => {
            hooks.onComplete && hooks.onComplete();
          }
        });

        // Fast premium reveal: compress the full 20.2s mechanical sequence to ~3.37s.
        // The final website fade adds ~0.65s, keeping the 3D reveal near 4.0s.
        masterTL.timeScale(5.5);

        // === SCENE 1: PREMIUM INTRO (0.0s – 2.3s) ===
        masterTL.addLabel('scene0', 0);

        masterTL.to(camRig, {
          radius: isMobile ? 6.1 : 4.75,
          angle: 0.62,
          height: 1.38,
          duration: 2.2,
          ease: 'power2.inOut'
        }, 0);
        masterTL.to(displayPivot.rotation, { x: -0.22, duration: 1.6, ease: 'power3.inOut' }, 0.7);


        // === SCENE 2: EXPLOSION (2.3s – 6.0s) ===
        masterTL.addLabel('scene1', 2.3);
        masterTL.call(() => soundEngine.playMechanicalWhoosh(0.85, 190, 680), null, 2.35);
        masterTL.call(() => soundEngine.playScrewTicks(6), null, 2.55);

        // Pull camera slightly wider so all 37 exploded parts stay inside frame
        masterTL.to(camRig, {
          radius: isMobile ? 8.2 : 6.45,
          height: 1.95,
          lookY: 0.45,
          duration: 3.1,
          ease: 'power2.inOut'
        }, 2.3);
        masterTL.to(shadowPlane.material, { opacity: 0.34, duration: 2.0 }, 2.4);

        // Screws & External Bottom
        masterTL.to(screwState, { offset: 1, spin: Math.PI * 6, duration: 1.4, ease: 'power2.out', onUpdate: updateScrews }, 2.45);
        animPart(masterTL, 'rubberFeet', true, 1.4, 2.5);
        animPart(masterTL, 'bottomCasing', true, 1.6, 2.6);

        // Display assembly rises and separates into 7 layers
        masterTL.to(displayPivot.position, { y: 0.56, z: -1.16, duration: 1.8, ease: 'power3.out' }, 2.55);
        ['displayBackCover', 'displayHinges', 'displayCables', 'lcdPanel', 'displayBezel', 'webcam', 'displayGlass'].forEach((k, i) => {
          animPart(masterTL, k, true, 1.75, 2.65 + i * 0.08);
        });

        // Keyboard assembly lifts
        masterTL.call(() => soundEngine.playSoftClick(1180, 0.05), null, 3.1);
        ['keyboardKeys', 'keyboardMembrane', 'keyboardFrame', 'palmRest', 'trackpad', 'trackpadCable', 'powerButton', 'upperCasing'].forEach((k, i) => {
          animPart(masterTL, k, true, 1.75, 2.95 + i * 0.07);
        });

        // Internal hardware fans out
        masterTL.call(() => soundEngine.playMechanicalWhoosh(0.65, 260, 820), null, 3.55);
        ['motherboard', 'cpu', 'gpu', 'ramModules', 'ssd', 'wifiCard', 'cmosBattery', 'thermalModule', 'heatPipes', 'heatSink', 'coolingFan'].forEach((k, i) => {
          animPart(masterTL, k, true, 1.7, 3.25 + i * 0.07);
        });

        // Power & Connectivity spread outward/downward
        ['mainBattery', 'speakers', 'chargingConnector', 'usbPorts', 'hdmiPort', 'audioJack', 'ribbonCables', 'internalConnectors'].forEach((k, i) => {
          animPart(masterTL, k, true, 1.6, 3.45 + i * 0.06);
        });

        // === SCENE 3: 360-DEGREE SHOWCASE (6.0s – 10.6s) ===
        masterTL.addLabel('scene2', 6.0);
        masterTL.to(labelState, { opacity: 1, duration: 0.6 }, 6.15);
        masterTL.to(camRig, {
          angle: 0.62 + Math.PI * 2,
          height: 1.75,
          duration: 4.5,
          ease: 'sine.inOut'
        }, 6.0);
        masterTL.to(labelState, { opacity: 0, duration: 0.45 }, 10.15);

        // === SCENE 4: TECHNICALLY LOGICAL REASSEMBLY (10.6s – 15.2s) ===
        masterTL.addLabel('scene3', 10.6);
        masterTL.call(() => soundEngine.playMechanicalWhoosh(0.75, 580, 210), null, 10.65);

        // Step 4.1: Bottom casing, battery & speakers seat
        animPart(masterTL, 'bottomCasing', false, 1.15, 10.7);
        animPart(masterTL, 'mainBattery', false, 1.15, 10.95);
        animPart(masterTL, 'speakers', false, 1.1, 11.05);

        // Step 4.2: Motherboard & I/O ports seat
        masterTL.call(() => soundEngine.playPrecisionSnap(), null, 11.5);
        animPart(masterTL, 'motherboard', false, 1.1, 11.2);
        ['chargingConnector', 'usbPorts', 'hdmiPort', 'audioJack', 'internalConnectors'].forEach((k, i) => {
          animPart(masterTL, k, false, 0.95, 11.4 + i * 0.05);
        });

        // Step 4.3: CPU, GPU, RAM, SSD, Wi-Fi, CMOS slot cleanly into motherboard
        masterTL.call(() => soundEngine.playPrecisionSnap(), null, 12.15);
        ['cpu', 'gpu', 'ramModules', 'ssd', 'wifiCard', 'cmosBattery'].forEach((k, i) => {
          animPart(masterTL, k, false, 0.95, 11.8 + i * 0.06);
        });

        // Step 4.4: Thermal cold-plate, heat pipes, heatsink, cooling fan & ribbons
        masterTL.call(() => soundEngine.playSoftClick(1340, 0.05), null, 12.7);
        ['thermalModule', 'heatPipes', 'heatSink', 'coolingFan', 'ribbonCables', 'trackpadCable'].forEach((k, i) => {
          animPart(masterTL, k, false, 0.95, 12.25 + i * 0.06);
        });

        // Step 4.5: Upper casing, palm rest, trackpad, keyboard assembly & power button
        masterTL.call(() => soundEngine.playPrecisionSnap(), null, 13.3);
        ['upperCasing', 'palmRest', 'trackpad', 'keyboardFrame', 'keyboardMembrane', 'keyboardKeys', 'powerButton'].forEach((k, i) => {
          animPart(masterTL, k, false, 1.0, 12.85 + i * 0.06);
        });

        // Step 4.6: Display layers recombine and seat onto hinges
        ['displayHinges', 'displayCables', 'displayBackCover', 'lcdPanel', 'webcam', 'displayBezel', 'displayGlass'].forEach((k, i) => {
          animPart(masterTL, k, false, 1.05, 13.3 + i * 0.05);
        });
        masterTL.to(displayPivot.position, { y: 0.08, z: -1.02, duration: 1.15, ease: 'power3.inOut' }, 13.6);

        // Step 4.7: Screws tighten & rubber feet seat
        masterTL.call(() => soundEngine.playScrewTicks(6), null, 14.15);
        masterTL.to(screwState, { offset: 0, spin: 0, duration: 1.0, ease: 'power2.inOut', onUpdate: updateScrews }, 14.1);
        animPart(masterTL, 'rubberFeet', false, 0.85, 14.25);

        // Return camera toward hero framing
        masterTL.to(camRig, {
          radius: isMobile ? 5.6 : 4.35,
          angle: 0.28 + Math.PI * 2,
          height: 1.28,
          lookY: 0.62,
          lookZ: -0.35,
          duration: 3.6,
          ease: 'power2.inOut'
        }, 11.4);
        masterTL.to(shadowPlane.material, { opacity: 0.72, duration: 1.2 }, 13.8);

        // === SCENE 5: POWER ON (15.2s – 18.0s) ===
        masterTL.addLabel('scene4', 15.2);
        masterTL.to(displayPivot.rotation, { x: -0.18, duration: 0.8, ease: 'power2.out' }, 15.2);
        masterTL.to(camRig, {
          angle: Math.PI * 2,
          radius: isMobile ? 4.8 : 3.85,
          height: 1.14,
          lookY: 0.96,
          lookZ: -0.95,
          duration: 1.8,
          ease: 'power2.inOut'
        }, 15.2);

        // Power button illuminates #2563EB
        masterTL.call(() => soundEngine.playPowerOnChime(), null, 15.45);
        masterTL.to(matPowerLed, { emissiveIntensity: 2.2, duration: 0.45 }, 15.45);

        // Keyboard backlight activates
        masterTL.to(matKeycap, { emissiveIntensity: 0.34, duration: 0.65, ease: 'power2.out' }, 15.65);

        // Cooling fan starts subtle spin
        masterTL.to(camRig, { fanSpinSpeed: 0.28, duration: 0.8 }, 15.6);

        // LCD Display powers on with blue startup animation
        masterTL.to(matLcd, { emissiveIntensity: 0.88, duration: 0.5 }, 15.85);
        masterTL.to(camRig, {
          screenBoot: 1,
          duration: 1.9,
          ease: 'power1.inOut',
          onUpdate: () => drawLcdScreen(camRig.screenBoot)
        }, 15.85);

        // === SCENE 6: WEBSITE REVEAL (18.0s – 20.2s) ===
        masterTL.addLabel('scene5', 18.0);
        masterTL.to(camRig, {
          radius: 0.68,
          height: 1.12,
          lookY: 1.12,
          lookZ: -1.12,
          duration: 1.65,
          ease: 'power3.in'
        }, 18.0);
        masterTL.call(() => hooks.onReveal && hooks.onReveal(), null, 19.35);

        /* -----------------------------------------------------------------
           RENDER LOOP & RESOURCE DISPOSAL
        ----------------------------------------------------------------- */
        let rafId = null;
        let isDisposed = false;
        const clock = new THREE.Clock();

        function animate() {
          if (isDisposed) return;
          if (hooks.manual) return; // offline rendering drives frames via renderAt()
          rafId = requestAnimationFrame(animate);
          drawFrame();
        }

        function drawFrame() {

          // Subtle studio levitation during Intro & Showcase
          const t = masterTL.time();
          laptopRoot.position.y = 0;

          if (!hooks.manual && camRig.fanSpinSpeed > 0.001) {
            fanRotor.rotation.y += camRig.fanSpinSpeed;
          }

          // Orbit camera from rig parameters
          const cx = Math.sin(camRig.angle) * camRig.radius;
          const cz = Math.cos(camRig.angle) * camRig.radius + (t >= 18.0 ? -0.95 * ((t - 18.0) / 2.2) : 0);
          camera.position.set(cx, camRig.height, cz);
          camera.lookAt(0, camRig.lookY, camRig.lookZ);

          updateCalloutLabels();
          renderer.render(scene, camera);
        }

        animate();

        function handleResize() {
          if (isDisposed || !container) return;
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          camera.aspect = w / Math.max(1, h);
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
        window.addEventListener('resize', handleResize);

        function dispose() {
          if (isDisposed) return;
          isDisposed = true;
          if (rafId) cancelAnimationFrame(rafId);
          window.removeEventListener('resize', handleResize);
          masterTL.kill();
          soundEngine.stopAll();

          scene.traverse((obj) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) {
              if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
              else obj.material.dispose();
            }
          });
          envRT.dispose();
          pmrem.dispose();
          renderer.dispose();
          if (renderer.domElement && renderer.domElement.parentNode) {
            renderer.domElement.parentNode.removeChild(renderer.domElement);
          }
        }

        return {
          dispose,
          pause: () => masterTL.pause(),
          play: () => masterTL.play(),
          /** Offline render: pose everything at timeline time `t` (seconds) and draw one frame. */
          renderAt: (t) => {
            masterTL.pause();
            masterTL.seek(t, false);
            camRig.fanSpinSpeed > 0.001 && (fanRotor.rotation.y += camRig.fanSpinSpeed * 3);
            drawFrame();
          },
          /** Fit the remaining sequence (up to the page reveal at 19.35 s timeline time) into `seconds`. */
          fitTo: (seconds) => {
            const remaining = Math.max(0.1, 19.35 - masterTL.time());
            masterTL.timeScale(Math.max(3.5, Math.min(9, remaining / Math.max(0.5, seconds))));
          },
          paused: () => masterTL.paused(),
        };
      }

function checkWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));
  } catch (_) {
    return false;
  }
}

export function supportsWebGL() {
  return checkWebGL();
}

/** Start the intro inside `container`. Returns a controller with dispose(). */
export function startLaptopIntro(container, labelsLayer, hooks = {}) {
  return init3DExperience(container, labelsLayer, hooks);
}
