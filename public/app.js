import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

// --- State ---
const state = {
    length: 10000,
    width: 8000,
    wallHeight: 3000,
    roofAngle: 30
};

// --- Three.js Setup ---
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1e293b);
scene.fog = new THREE.FogExp2(0x1e293b, 0.00002);

const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 100, 100000);
camera.position.set(15000, 15000, 15000);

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
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
hemiLight.position.set(0, 20000, 0);
scene.add(hemiLight);

const gridHelper = new THREE.GridHelper(30000, 30, 0x444444, 0x222222);
scene.add(gridHelper);
const axesHelper = new THREE.AxesHelper(2000);
scene.add(axesHelper);

// --- Materials ---
const matFoundation = new THREE.MeshStandardMaterial({
    color: 0x555555, roughness: 0.9, metalness: 0, flatShading: true
});
const matWalls = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0, roughness: 0.5, metalness: 0.1, flatShading: true, side: THREE.DoubleSide
});
const matRoof = new THREE.MeshStandardMaterial({
    color: 0xa94442, roughness: 0.6, metalness: 0.1, flatShading: true, side: THREE.DoubleSide
});

// --- UI Logic ---
function updateDisplay(id, val) {
    document.getElementById(`val-${id}`).textContent = val;
    state[id] = parseInt(val);
}

['length', 'width', 'height', 'angle'].forEach(id => {
    document.getElementById(id).addEventListener('input', (e) => updateDisplay(id, e.target.value));
});

function updateVisibility() {
    const showRoof = document.getElementById('vis-roof').checked;
    const showWalls = document.getElementById('vis-walls').checked;
    const showFound = document.getElementById('vis-foundation').checked;

    houseGroup.traverse(child => {
        if (child.name === 'roof') child.visible = showRoof;
        if (child.name === 'walls') child.visible = showWalls;
        if (child.name === 'foundation') child.visible = showFound;
    });
}

document.getElementById('vis-roof').addEventListener('change', updateVisibility);
document.getElementById('vis-walls').addEventListener('change', updateVisibility);
document.getElementById('vis-foundation').addEventListener('change', updateVisibility);

// Generate Logic
let houseGroup = new THREE.Group();
scene.add(houseGroup);
let generatedBlob = null;

async function generateStructure() {
    const btn = document.getElementById('generate-btn');
    const dlBtn = document.getElementById('download-btn');
    const loader = document.getElementById('loader');

    btn.disabled = true;
    dlBtn.disabled = true;
    loader.style.display = 'flex';
    const startTime = Date.now();

    try {
        const response = await fetch('/api/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                length: state.length,
                width: state.width,
                wallHeight: state.height || 3000,
                roofAngle: state.angle || 30
            })
        });

        if (!response.ok) throw new Error('Generation failed');
        const data = await response.json();

        // Clear old meshes
        houseGroup.clear();

        const stlLoader = new STLLoader();

        const processPart = (base64, material) => {
            const binaryString = window.atob(base64);
            const len = binaryString.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);
            const geometry = stlLoader.parse(bytes.buffer);

            // Standard Alignment: Rotate -90 on X (Z-up to Y-up)
            geometry.rotateX(-Math.PI / 2);

            const mesh = new THREE.Mesh(geometry, material);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            return mesh;
        };

        if (data.parts) {
            const meshFound = processPart(data.parts.foundation, matFoundation);
            meshFound.name = 'foundation';

            const meshWalls = processPart(data.parts.walls, matWalls);
            meshWalls.name = 'walls';

            const meshRoof = processPart(data.parts.roof, matRoof);
            meshRoof.name = 'roof';

            houseGroup.add(meshFound);
            houseGroup.add(meshWalls);
            houseGroup.add(meshRoof);

            updateVisibility();
        }

        // Center the whole group
        const box = new THREE.Box3().setFromObject(houseGroup);
        const center = box.getCenter(new THREE.Vector3());
        // Align bottom to y=0
        const yOffset = -box.min.y;

        houseGroup.position.set(-center.x, yOffset, -center.z);

        // Export for Download (Merge Logic via Exporter)
        // We export the group so it maintains relative positions
        const exporter = new STLExporter();
        const result = exporter.parse(houseGroup, { binary: true });
        generatedBlob = new Blob([result], { type: 'model/stl' });
        dlBtn.disabled = false;

        // Stats
        let tris = 0;
        houseGroup.traverse(c => { if (c.geometry) tris += c.geometry.attributes.position.count / 3; });
        document.getElementById('stat-tris').textContent = Math.round(tris).toLocaleString();
        document.getElementById('stat-size').textContent = Math.round(data.size / 1024) + ' KB';
        document.getElementById('stat-time').textContent = (Date.now() - startTime) + ' ms';

    } catch (e) {
        console.error(e);
        alert('Error: ' + e.message);
    } finally {
        btn.disabled = false;
        loader.style.display = 'none';
    }
}

function downloadModel() {
    if (!generatedBlob) return;
    const url = URL.createObjectURL(generatedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `house_bim_${state.length}x${state.width}.stl`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

document.getElementById('generate-btn').addEventListener('click', generateStructure);
document.getElementById('download-btn').addEventListener('click', downloadModel);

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
state.height = 3000;
state.angle = 30;
generateStructure();
animate();
