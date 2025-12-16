import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

// --- State ---
const state = {
    length: 6000,
    width: 4000,
    wallHeight: 2438
};

// --- Three.js Setup ---
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1e293b);
scene.fog = new THREE.FogExp2(0x1e293b, 0.00002);

const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 100, 100000);
camera.position.set(8000, 8000, 8000);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.shadowMap.enabled = true;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;

// Lights
const ambientLight = new THREE.AmbientLight(0x404040, 2);
scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 2);
dirLight.position.set(5000, 10000, 7500);
dirLight.castShadow = true;
scene.add(dirLight);

const gridHelper = new THREE.GridHelper(20000, 20, 0x444444, 0x222222);
scene.add(gridHelper);

// Materials
const matWood = new THREE.MeshStandardMaterial({
    color: 0xdeb887, // Burlywood
    roughness: 0.8,
    metalness: 0.0,
    flatShading: true
});

// UI Logic
function updateDisplay(id, val) {
    document.getElementById(`val-${id}`).textContent = Math.round(val);
    state[id] = parseInt(val);
}

['length', 'width', 'height'].forEach(id => {
    document.getElementById(id).addEventListener('input', (e) => updateDisplay(id, e.target.value));
});

// Generate Logic
let currentMesh = null;
let generatedBlob = null;

async function generateFrame() {
    const btn = document.getElementById('generate-btn');
    const dlBtn = document.getElementById('download-btn');
    const loader = document.getElementById('loader');

    btn.disabled = true;
    dlBtn.disabled = true;
    loader.style.display = 'flex';
    const startTime = Date.now();

    try {
        const response = await fetch('/api/generate-framing', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                length: state.length,
                width: state.width,
                wallHeight: state.wallHeight // map id 'height' to this
            })
        });

        if (!response.ok) throw new Error('Generation failed');
        const data = await response.json();

        if (currentMesh) {
            scene.remove(currentMesh);
            currentMesh.geometry.dispose();
        }

        const binaryString = window.atob(data.parts.framing);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);

        generatedBlob = new Blob([bytes], { type: 'model/stl' });
        dlBtn.disabled = false;

        const stlLoader = new STLLoader();
        const geometry = stlLoader.parse(bytes.buffer);

        // Standard Alignment
        geometry.rotateX(-Math.PI / 2);

        currentMesh = new THREE.Mesh(geometry, matWood);
        currentMesh.castShadow = true;
        currentMesh.receiveShadow = true;
        scene.add(currentMesh);

        // Center view
        const box = new THREE.Box3().setFromObject(currentMesh);
        const center = box.getCenter(new THREE.Vector3());
        currentMesh.position.set(-center.x, -box.min.y, -center.z);

        // Stats
        const tris = geometry.attributes.position.count / 3;
        // Estimate studs: Volume of one stud vs volume of mesh? 
        // Or simplified: (Length / 406 * 2) + (Width / 406 * 2)
        const estStuds = Math.ceil(state.length / 406.4) * 2 + Math.ceil(state.width / 406.4) * 2;

        document.getElementById('stat-tris').textContent = Math.round(tris).toLocaleString();
        document.getElementById('stat-studs').textContent = `~${estStuds}`;
        document.getElementById('stat-time').textContent = (Date.now() - startTime) + ' ms';

    } catch (e) {
        console.error(e);
        alert('Error: ' + e.message);
    } finally {
        btn.disabled = false;
        loader.style.display = 'none';
    }
}

function downloadFrame() {
    if (!generatedBlob) return;
    const url = URL.createObjectURL(generatedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `frame_US_${state.length}x${state.width}.stl`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

document.getElementById('generate-btn').addEventListener('click', generateFrame);
document.getElementById('download-btn').addEventListener('click', downloadFrame);

// Setup height map
document.getElementById('height').addEventListener('input', (e) => {
    state.wallHeight = parseInt(e.target.value);
});

window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
});

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

// Init
generateFrame();
animate();
