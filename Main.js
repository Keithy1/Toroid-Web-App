import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// --- Global State and Constants ---
let isPaused = false;
let flowSpeed = 1.0;
let isAutoNavigating = false;
const PARTICLE_COUNT = 3000;
const R = 3.2; 
const r_minor = 2.8;

// --- DOM Elements ---
const canvasContainer = document.getElementById('canvas-container');
const pauseButton = document.getElementById('pause-button');
const resetButton = document.getElementById('reset-button');
const autoNavButton = document.getElementById('autonav-button');
const flowSpeedSlider = document.getElementById('flow-speed-slider');
const flowSpeedValue = document.getElementById('flow-speed-value');

// --- Three.js Scene Setup ---
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
// Corrected typo here: antialias instead of antalias
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
canvasContainer.appendChild(renderer.domElement);
camera.position.z = 12;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;

// --- Particle Arrays ---
const orbMeshes = [];
const spiralMeshes = [];

// --- Auto-Navigation ---
let autoNavTargetPos = new THREE.Vector3();
let autoNavTargetLookAt = new THREE.Vector3();

function generateNewAutoNavTarget() {
    const radius = Math.random() * 8 + 8;
    const phi = Math.random() * Math.PI * 2;
    const theta = Math.random() * Math.PI;
    autoNavTargetPos.setFromSphericalCoords(radius, phi, theta);
    autoNavTargetLookAt.set(
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4
    );
}

// --- Helper Functions ---
const createGlowTexture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.2, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.4, 'rgba(200,200,255,0.4)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
};

const createGalaxyTexture = () => {
    const canvas = document.createElement('canvas');
    const size = 256;
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    const centerX = size / 2, centerY = size / 2;

    for (let i = 0; i < 200; i++) {
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.random() * 0.5 + 0.1})`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 1, 1);
    }

    const coreRadius = size / 16;
    const coreGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, coreRadius);
    coreGradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
    coreGradient.addColorStop(0.15, 'rgba(0, 0, 0, 1)');
    coreGradient.addColorStop(0.2, 'rgba(255, 200, 80, 1)');
    coreGradient.addColorStop(0.4, 'rgba(255, 255, 220, 0.8)');
    coreGradient.addColorStop(1, 'rgba(200, 200, 255, 0)');
    ctx.fillStyle = coreGradient;
    ctx.fillRect(0, 0, size, size);

    const arms = 2 + Math.floor(Math.random() * 2);
    for (let arm = 0; arm < arms; arm++) {
        const armAngleOffset = Math.random() * Math.PI * 2;
        const armAngle = arm * (Math.PI * 2 / arms) + armAngleOffset;
        const b = 0.3, a = coreRadius * 1.5;
        for (let i = 0; i < 200; i++) {
            const angle = i / 50;
            const radius = a * Math.exp(b * angle);
            if (radius > size / 2) break;
            const rotation = angle + armAngle;
            const x = centerX + Math.cos(rotation) * radius + (Math.random() - 0.5) * 10;
            const y = centerY + Math.sin(rotation) * radius + (Math.random() - 0.5) * 10;
            const clumpSize = Math.random() * 4 + 1;
            const clumpAlpha = Math.random() * 0.4 + 0.3;
            const clumpGradient = ctx.createRadialGradient(x, y, 0, x, y, clumpSize);
            clumpGradient.addColorStop(0, `rgba(220, 220, 255, ${clumpAlpha})`);
            clumpGradient.addColorStop(1, `rgba(200, 200, 255, 0)`);
            ctx.fillStyle = clumpGradient;
            ctx.fillRect(x - clumpSize, y - clumpSize, clumpSize * 2, clumpSize * 2);
        }
    }
    return new THREE.CanvasTexture(canvas);
};

const getPinchedTorusPoint = (u, v) => {
    const pinchAmount = 0.5;
    const pinchFactor = 1.0 - pinchAmount * Math.pow(Math.sin(v), 2);
    const x = (R + r_minor * Math.cos(v) * pinchFactor) * Math.cos(u);
    const y = r_minor * Math.sin(v);
    const z = (R + r_minor * Math.cos(v) * pinchFactor) * Math.sin(u);
    return new THREE.Vector3(x, y, z);
};

// --- Animation Logic ---
function updateMeshes(meshes) {
    meshes.forEach(mesh => {
        mesh.userData.v += mesh.userData.speed * flowSpeed;
        if (mesh.userData.v > Math.PI * 2) {
            mesh.userData.v -= Math.PI * 2;
            mesh.userData.u = Math.random() * Math.PI * 2;
        }
        const { u, v } = mesh.userData;
        const currentPos = getPinchedTorusPoint(u, v);
        mesh.position.copy(currentPos);
        
        const delta = 0.01;
        const nextPosV = getPinchedTorusPoint(u, v + delta);
        const tangent = nextPosV.sub(currentPos).normalize();
        const nextPosU = getPinchedTorusPoint(u + delta, v);
        const bitangent = nextPosU.sub(currentPos).normalize();
        const normal = new THREE.Vector3().crossVectors(tangent, bitangent).normalize();
        mesh.up.copy(normal);

        if (tangent.lengthSq() > 0.0001) {
            mesh.lookAt(mesh.position.clone().add(tangent));
        }
    });
}

function animate() {
    requestAnimationFrame(animate);
    
    if (isAutoNavigating) {
        camera.position.lerp(autoNavTargetPos, 0.01);
        controls.target.lerp(autoNavTargetLookAt, 0.01);
        if (camera.position.distanceTo(autoNavTargetPos) < 1.0) {
            generateNewAutoNavTarget();
        }
    }
    
    controls.update();
    if (!isPaused) {
        updateMeshes(orbMeshes);
        updateMeshes(spiralMeshes);
    }
    renderer.render(scene, camera);
}

// --- Initialization ---
function init() {
    scene.background = new THREE.Color(0x000000);

    // Create particles
    const astroColors = [
        new THREE.Color(0xa9c1ff), new THREE.Color(0xfff4e8), 
        new THREE.Color(0xffdcb1), new THREE.Color(0xffa8a8), 
        new THREE.Color(0xffc5ff)
    ];
    const orbGeometry = new THREE.PlaneGeometry(0.08, 0.08);
    const spiralGeometry = new THREE.PlaneGeometry(0.35, 0.35);
    const orbMaterial = new THREE.MeshBasicMaterial({ map: createGlowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const spiralMaterial = new THREE.MeshBasicMaterial({ map: createGalaxyTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const particleData = { u: Math.random() * Math.PI * 2, v: Math.random() * Math.PI * 2, speed: Math.random() * 0.01 + 0.005 };
        let mesh;
        if (Math.random() < 0.1) {
            mesh = new THREE.Mesh(spiralGeometry, spiralMaterial.clone());
            mesh.material.map = createGalaxyTexture();
            spiralMeshes.push(mesh);
        } else {
            mesh = new THREE.Mesh(orbGeometry, orbMaterial.clone());
            mesh.material.color = astroColors[Math.floor(Math.random() * astroColors.length)];
            orbMeshes.push(mesh);
        }
        mesh.userData = particleData;
        scene.add(mesh);
    }

    // Initialize UI
    document.getElementById('logo-container').innerHTML = `<svg class="w-6 h-6" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="48" stroke="currentColor" strokeWidth="4"/><circle cx="50" cy="50" r="10" fill="currentColor"/></svg>`;
    document.getElementById('nav-link-vis').innerHTML = `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M7 3a1 1 0 000 2h6a1 1 0 100-2H7zM4 7a1 1 0 011-1h10a1 1 0 110 2H5a1 1 0 01-1-1zM2 11a2 2 0 012-2h12a2 2 0 012 2v4a2 2 0 01-2 2H4a2 2 0 01-2-2v-4z" clip-rule="evenodd"></path></svg> 3D Visualization`;
    document.getElementById('nav-link-research').innerHTML = `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1zm1 3a1 1 0 100 2h6a1 1 0 100-2H7z" clip-rule="evenodd"></path></svg> Research`;
    
    updatePauseButton();
    resetButton.innerHTML = `<span class="hidden sm:inline">Reset</span><svg class="w-5 h-5 sm:hidden" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M10 3a1 1 0 011 1v1.268a8 8 0 11-2 0V4a1 1 0 011-1zM10 2a2 2 0 00-2 2v1.268a8 8 0 104 0V4a2 2 0 00-2-2z" clip-rule="evenodd"></path></svg>`;
    updateAutoNavButton();

    // Event Listeners
    flowSpeedSlider.addEventListener('input', (e) => {
        flowSpeed = parseFloat(e.target.value);
        flowSpeedValue.textContent = flowSpeed.toFixed(2);
    });

    pauseButton.addEventListener('click', () => {
        isPaused = !isPaused;
        updatePauseButton();
    });

    resetButton.addEventListener('click', () => {
        [...orbMeshes, ...spiralMeshes].forEach(mesh => {
            mesh.userData.u = Math.random() * Math.PI * 2;
            mesh.userData.v = Math.random() * Math.PI * 2;
        });
    });
    
    autoNavButton.addEventListener('click', () => {
        isAutoNavigating = !isAutoNavigating;
        controls.enabled = !isAutoNavigating;
        if(isAutoNavigating) generateNewAutoNavTarget();
        updateAutoNavButton();
    });

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
        if (e.code === 'Space') {
            e.preventDefault();
            isPaused = !isPaused;
            updatePauseButton();
        }
    });

    animate();
}

function updatePauseButton() {
    pauseButton.innerHTML = isPaused 
        ? `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z"></path></svg> <span class="hidden sm:inline">Play</span>`
        : `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z"></path></svg> <span class="hidden sm:inline">Pause</span>`;
}

function updateAutoNavButton() {
    autoNavButton.innerHTML = `<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path d="M12.03 2.03a1 1 0 011.414 0l4 4a1 1 0 01-1.414 1.414L13 4.414V17a1 1 0 11-2 0V4.414L7.97 7.47a1 1 0 01-1.414-1.414l4-4zM4 17a1 1 0 011-1h10a1 1 0 110 2H5a1 1 0 01-1-1z"></path></svg> <span class="hidden sm:inline">${isAutoNavigating ? 'Stop' : 'Auto'}</span>`;
    autoNavButton.classList.toggle('bg-blue-500', isAutoNavigating);
    autoNavButton.classList.toggle('hover:bg-blue-600', isAutoNavigating);
    autoNavButton.classList.toggle('bg-white/10', !isAutoNavigating);
    autoNavButton.classList.toggle('hover:bg-white/20', !isAutoNavigating);
}

init();
