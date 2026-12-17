import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

gsap.registerPlugin(ScrollTrigger);

/* -----------------------------
   CONFIG
----------------------------- */
const MODEL_URL = './Modelos/MuletaAnimacion.glb';
const CLIP_NAME = 'Animacion_Completa';

const state = {
  progress: 0,        // carga 0..100
  modelProgress: 0,   // scrub animación 0..1
  ready: false,
  reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches
};

/* -----------------------------
   DOM
----------------------------- */
const canvas = document.getElementById('webgl');
const loaderPct = document.getElementById('loaderPct');
const splash = document.getElementById('splash');
const header = document.getElementById('siteHeader');
const hotspot = document.getElementById('hotspot');
const menuToggle = document.getElementById('menuToggle');
const mainNav = document.querySelector('.main-nav');
const cursor = document.getElementById('cursor');
const cursorInner = cursor?.querySelector('.cursor-inner');

/* -----------------------------
   RENDERER / SCENE / CAMERA
----------------------------- */
let renderer = null;
let webglOk = false;
try {
  const testCanvas = document.createElement('canvas');
  const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
  if (gl) {
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false
    });
    webglOk = !!(renderer && renderer.getContext());
  } else {
    webglOk = false;
  }
} catch (e) {
  webglOk = false;
  renderer = null;
}

let scene=null,camera=null,pmrem=null,root=null,modelGroup=null,camTarget=null,pose={camX:0,camY:0.12,camZ:2.2,lookX:0,lookY:-0.02,lookZ:0,rotY:-0.25,rotX:0.05};
let action=null,mixer=null,clipDuration=1,model=null;
if (webglOk) {
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.useLegacyLights = false;

scene = new THREE.Scene();
camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.01, 100);
camera.position.set(0.6, 0.35, 2.2);

pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

const ambient = new THREE.AmbientLight(0xffffff, 0.55);
scene.add(ambient);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
keyLight.position.set(3, 4, 3);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffb7b7, 0.7);
fillLight.position.set(-3, 1.5, 2);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xED1C24, 1.2);
rimLight.position.set(-2, 2.5, -2);
scene.add(rimLight);

/* Grupo raíz para encuadrar el modelo */
root = new THREE.Group();
scene.add(root);

modelGroup = new THREE.Group();
root.add(modelGroup);

// estado de cámara/pose animable (prototipo visible)
camTarget = new THREE.Vector3(0, 0, 0);
pose = {
  camX: 0.0, camY: 0.10, camZ: 1.9,
  lookX: 0.18, lookY: -0.02, lookZ: 0,
  rotY: -0.25,
  rotX: 0.05
};

/* -----------------------------
   LOAD MODEL
----------------------------- */

const manager = new THREE.LoadingManager();
manager.onProgress = (_url, loaded, total) => {
  const pct = total ? Math.round((loaded / total) * 100) : 60;
  setProgress(pct);
};
manager.onError = (url) => {
  console.warn('Error cargando:', url);
};

const loader = new GLTFLoader(manager);

function setProgress(pct) {
  state.progress = Math.max(state.progress, pct);
  if (loaderPct) loaderPct.textContent = Math.round(state.progress) + '%';
}

function frameModel(object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // centrar
  object.position.sub(center);

  // escalar a tamaño cómodo
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const target = 1.1;
  const scale = target / maxDim;
  object.scale.setScalar(scale);

  // re-centrar tras escalar
  const box2 = new THREE.Box3().setFromObject(object);
  const center2 = new THREE.Vector3();
  box2.getCenter(center2);
  object.position.sub(center2);

  // ajuste vertical fino (prototipo centrado)
  object.position.y += 0.02;
}

function setupAnimation(gltf) {
  if (!gltf.animations || !gltf.animations.length) return;
  const clip = gltf.animations.find(c => c.name === CLIP_NAME) || gltf.animations[0];
  mixer = new THREE.AnimationMixer(gltf.scene);
  action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.clampWhenFinished = false;
  action.paused = false;
  action.enabled = true;
  action.time = 0;
  action.play();
  clipDuration = clip.duration || 1;
  console.info('[standly-gecko] clip:', clip.name, 'duration:', clipDuration.toFixed(2) + 's');
}

loader.load(
  MODEL_URL,
  (gltf) => {
    model = gltf.scene;
    model.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = false;
        node.receiveShadow = false;
        if (node.material) {
          node.material.envMapIntensity = 0.9;
          // leve mejora de contraste sin romper materiales originales
          if ('metalness' in node.material) {
            node.material.metalness = Math.min(0.8, (node.material.metalness ?? 0.2));
            node.material.roughness = Math.max(0.2, (node.material.roughness ?? 0.6));
          }
          node.material.needsUpdate = true;
        }
      }
    });

    frameModel(model);
    modelGroup.add(model);
    setupAnimation(gltf);
    setProgress(100);
    state.ready = true;
    startExperience();
  },
  (xhr) => {
    if (xhr.total) setProgress(Math.round((xhr.loaded / xhr.total) * 100));
  },
  (err) => {
    console.error('No se pudo cargar el GLB:', err);
    // fallback: mostramos la página igualmente
    setProgress(100);
    startExperience(true);
  }
);

// Fallback por si la carga se queda colgada (ruta/local)
setTimeout(() => {
  if (!state.ready) {
    setProgress(100);
    startExperience(true);
  }
}, 5000);

/* -----------------------------
   INTRO / SPLASH
----------------------------- */
function startExperience(fallback = false) {
  if (startExperience.done) return;
  startExperience.done = true;

  document.body.classList.add('loading');

  const tl = gsap.timeline({
    defaults: { ease: 'power3.out' },
    onComplete: () => {
      document.body.classList.remove('loading');
      splash.style.display = 'none';
      initScrollAnimations();
    }
  });

  tl.to('#loader', { autoAlpha: 0, duration: 0.4, delay: 0.15 })
    .to('.reveal-word', {
      y: 0,
      duration: 1,
      stagger: 0.12,
      ease: 'power4.out'
    })
    .to('.reveal-word', {
      y: '-115%',
      duration: 0.8,
      stagger: 0.06,
      ease: 'power3.in'
    }, '+=0.45')
    .to('#splash', {
      yPercent: -100,
      duration: 1.05,
      ease: 'power4.inOut'
    }, '-=0.2')
    .to('.hero-title-word', {
      y: 0,
      duration: 1.1,
      stagger: 0.1,
      ease: 'power4.out'
    }, '-=0.55')
    .from('.hero-eyebrow, .hero-lead, .hero-pills, .scroll-hint', {
      autoAlpha: 0,
      y: 24,
      duration: 0.8,
      stagger: 0.08
    }, '-=0.7');

  if (fallback) {
    console.warn('[standly-gecko] Modo fallback (modelo no cargado).');
  }
}

/* -----------------------------
   SCROLL ANIMATIONS
----------------------------- */
function initScrollAnimations() {
  // Animación del GLB: reproducción continua en bucle
  if (action && !state.reduced) {
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.paused = false;
    action.play();
  } else if (action) {
    // reduced motion: mostrar pose media estática
    action.paused = true;
    action.time = 0.45 * clipDuration;
    mixer && mixer.update(0);
  }

  // Pose/cámara por tramos: movimientos suaves, modelo visible a la derecha
  if (!state.reduced) {
    // hero -> story: ligero acercamiento (centrado)
    gsap.timeline({
      scrollTrigger: {
        trigger: '#producto',
        start: 'top 85%',
        end: 'top 10%',
        scrub: 1.5
      }
    })
    .to(pose, { camX: 0.0, camY: 0.12, camZ: 1.85, lookX: 0.15, lookY: -0.02, rotY: 0.25, rotX: 0.05, ease: 'none' }, 0);

    // story -> features: giro suave para mostrar detalle (centrado)
    gsap.timeline({
      scrollTrigger: {
        trigger: '#detalles',
        start: 'top 85%',
        end: 'top 15%',
        scrub: 1.5
      }
    })
    .to(pose, { camX: 0.0, camY: 0.14, camZ: 1.95, lookX: 0.10, lookY: -0.01, rotY: 0.9, rotX: 0.04, ease: 'none' }, 0);

    // CTA: encuadre limpio centrado
    gsap.timeline({
      scrollTrigger: {
        trigger: '#cta',
        start: 'top 80%',
        end: 'center center',
        scrub: 1.5
      }
    })
    .to(pose, { camX: 0.0, camY: 0.12, camZ: 2.1, lookX: 0.05, lookY: 0.0, rotY: 1.3, rotX: 0.03, ease: 'none' }, 0);
  }

  // apariciones de secciones
  const revealEls = [
    '.story-left .eyebrow', '.story-left .section-title', '.story-left .section-lead',
    '.features-head', '.feature-card',
    '.why-media', '.why-copy .eyebrow', '.why-copy .section-title', '.why-copy .section-lead', '.check-list li', '.why-copy .btn',
    '.specs-head', '.specs-table tr', '.specs-note',
    '.cta .eyebrow', '.cta-title', '.cta-lead', '.cta .btn',
    '.contact-copy .eyebrow', '.contact-copy .section-title', '.contact-copy .section-lead', '.contact-meta', '.contact-form'
  ];

  revealEls.forEach((sel) => {
    gsap.utils.toArray(sel).forEach((el, i) => {
      gsap.from(el, {
        autoAlpha: 0,
        y: 30,
        duration: 0.8,
        ease: 'power2.out',
        delay: sel === '.feature-card' || sel === '.specs-table tr' || sel === '.check-list li' ? (i % 4) * 0.06 : 0,
        scrollTrigger: {
          trigger: el,
          start: 'top 86%',
          once: true
        }
      });
    });
  });

  // manifiesto marquee velocidad/entrada sutil
  gsap.from('.manifesto-title, .manifesto-label', {
    autoAlpha: 0, y: 40, stagger: 0.1, duration: 0.9,
    scrollTrigger: { trigger: '.manifesto', start: 'top 75%', once: true }
  });

  // cambio de fondo (blueprint: capas)
  const bgBlack = document.querySelector('.bg-black');
  const bgAccent = document.querySelector('.bg-accent');
  const setBg = (mode) => {
    bgBlack.classList.toggle('active', mode === 'black');
    bgAccent.classList.toggle('active', mode === 'accent');
  };

  ScrollTrigger.create({
    trigger: '#cta',
    start: 'top 60%',
    end: 'bottom 40%',
    onEnter: () => setBg('accent'),
    onEnterBack: () => setBg('accent'),
    onLeave: () => setBg('black'),
    onLeaveBack: () => setBg('black')
  });

  // mostrar hotspot cerca de producto
  ScrollTrigger.create({
    trigger: '#producto',
    start: 'top 60%',
    end: 'bottom 30%',
    onEnter: () => hotspot.classList.add('visible'),
    onEnterBack: () => hotspot.classList.add('visible'),
    onLeave: () => hotspot.classList.remove('visible'),
    onLeaveBack: () => hotspot.classList.remove('visible')
  });

  // header scroll
  ScrollTrigger.create({
    start: 10,
    onUpdate: (self) => header.classList.toggle('scrolled', self.scroll() > 10)
  });
}

} else {
  // Fallback: sin WebGL/aceleración gráfica, mostrar la web sin 3D
  console.info('[standly-gecko] WebGL no disponible: mostrando versión sin 3D.');
  const splashEl = document.getElementById('splash');
  const loaderPctEl = document.getElementById('loaderPct');
  if (loaderPctEl) loaderPctEl.textContent = '100%';
  if (splashEl) splashEl.style.display = 'none';
  document.body.classList.remove('loading');
  // mostrar contenido hero sin animación 3D
  document.querySelectorAll('.hero-title-word, .reveal-word').forEach(el => { el.style.transform = 'none'; el.style.opacity = '1'; });
  document.querySelectorAll('.hero-eyebrow, .hero-lead, .hero-pills, .scroll-hint').forEach(el => { el.style.opacity = '1'; el.style.transform = 'none'; });
  // reveals básicos al hacer scroll
  const revealEls = ['.story-left .eyebrow', '.story-left .section-title', '.story-left .section-lead','.features-head', '.feature-card','.why-media', '.why-copy .eyebrow', '.why-copy .section-title', '.why-copy .section-lead', '.check-list li', '.why-copy .btn','.specs-head', '.specs-table tr', '.specs-note','.cta .eyebrow', '.cta-title', '.cta-lead', '.cta .btn','.contact-copy .eyebrow', '.contact-copy .section-title', '.contact-copy .section-lead', '.contact-meta', '.contact-form','.manifesto-title, .manifesto-label'];
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((entries)=>{entries.forEach(en=>{if(en.isIntersecting){en.target.style.opacity='1'; en.target.style.transform='none'; io.unobserve(en.target);}})},{threshold:0.12}) : null;
  revealEls.forEach(sel=>document.querySelectorAll(sel).forEach(el=>{el.style.opacity='0'; el.style.transform='translateY(16px)'; el.style.transition='opacity .6s ease, transform .6s ease'; if(io) io.observe(el); else {el.style.opacity='1'; el.style.transform='none';}}));
  const headerEl = document.getElementById('siteHeader');
  window.addEventListener('scroll', ()=>{ if(headerEl) headerEl.classList.toggle('scrolled', window.scrollY>10); }, {passive:true});
}

/* -----------------------------
   HOTSPOT: scroll a detalles
----------------------------- */
hotspot?.addEventListener('click', () => {
  document.getElementById('detalles')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

/* -----------------------------
   MENU MOVIL
----------------------------- */
menuToggle?.addEventListener('click', () => {
  const open = mainNav.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
});
mainNav?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  mainNav.classList.remove('open');
  menuToggle?.setAttribute('aria-expanded', 'false');
}));

/* -----------------------------
   CUSTOM CURSOR (lerp, blueprint)
----------------------------- */
if (cursor && cursorInner && window.matchMedia('(pointer:fine)').matches) {
  let mx = window.innerWidth / 2, my = window.innerHeight / 2;
  let cx = mx, cy = my;
  window.addEventListener('mousemove', (e) => { mx = e.clientX; my = e.clientY; });
  const tickCursor = () => {
    cx += (mx - cx) * 0.14;
    cy += (my - cy) * 0.14;
    cursor.style.transform = `translate(${cx}px, ${cy}px)`;
    requestAnimationFrame(tickCursor);
  };
  tickCursor();

  document.querySelectorAll('a, button, .feature-card, .hotspot').forEach(el => {
    el.addEventListener('mouseenter', () => cursor.classList.add('hover'));
    el.addEventListener('mouseleave', () => cursor.classList.remove('hover'));
  });
}

/* -----------------------------
   FORM (demo)
----------------------------- */
const form = document.getElementById('contactForm');
const formNote = document.getElementById('formNote');
const submitBtn = document.getElementById('submitBtn');
form?.addEventListener('submit', (e) => {
  e.preventDefault();
  submitBtn.disabled = true;
  submitBtn.querySelector('.btn-text').textContent = 'Enviado ✓';
  formNote.textContent = 'Gracias. Esto es una demo: conecta el formulario a tu email o backend cuando quieras.';
  setTimeout(() => {
    submitBtn.disabled = false;
    submitBtn.querySelector('.btn-text').textContent = 'Enviar mensaje';
  }, 2500);
});

/* -----------------------------
   RENDER LOOP
----------------------------- */
function onResize() {
  if (!webglOk || !renderer || !camera) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // encuadre responsive
  if (w < 760) {
    pose.camZ = 2.8;
    pose.camX = 0.0;
  }
}
window.addEventListener('resize', onResize);
onResize();

const clock = new THREE.Clock();
function animate() {
  if (!webglOk || !renderer || !camera || !scene) return;
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const t = clock.getElapsedTime();

  // suavizado de cámara/pose
  camera.position.x += (pose.camX - camera.position.x) * 0.05;
  camera.position.y += (pose.camY - camera.position.y) * 0.05;
  camera.position.z += (pose.camZ - camera.position.z) * 0.05;

  camTarget.x += (pose.lookX - camTarget.x) * 0.05;
  camTarget.y += (pose.lookY - camTarget.y) * 0.05;
  camTarget.z += (pose.lookZ - camTarget.z) * 0.05;
  camera.lookAt(camTarget);

  // rotación suave del modelo + flotación leve
  modelGroup.rotation.y += ((pose.rotY) - modelGroup.rotation.y) * 0.04;
  modelGroup.rotation.x += ((pose.rotX) - modelGroup.rotation.x) * 0.04;
  modelGroup.position.y = Math.sin(t * 0.8) * 0.01;

  // animación continua
  if (mixer && !state.reduced) {
    mixer.update(delta);
  }

  renderer.render(scene, camera);
}
if (webglOk) animate();
