import type * as Three from 'three';

type ThreeModule = typeof Three;

/** One square of the board, in world units. */
const SQUARE = 1;
const LIGHT_SQUARE = 0xeed9b6;
const DARK_SQUARE = 0x9c6b43;
const WHITE_PIECE = 0xf4ecdc;
const BLACK_PIECE = 0x2a2624;
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

export interface WorldScene {
	dispose(): void;
}

/**
 * The World: a small island with a giant chessboard in the starting position, trees around it and a
 * sky. Drag to look around, scroll or pinch to zoom. Three.js is loaded only here, on this page.
 */
export interface WorldOptions {
	reducedMotion: boolean;
	/** The temple's label, e.g. "Library". */
	libraryLabel: string;
	/** A click or tap on the temple. */
	onLibrary(): void;
}

export async function createWorld(host: HTMLElement, options: WorldOptions): Promise<WorldScene> {
	const reducedMotion = options.reducedMotion;
	const THREE = await import('three');
	const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');

	const renderer = new THREE.WebGLRenderer({ antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.domElement.style.display = 'block';
	renderer.domElement.style.touchAction = 'none';
	host.append(renderer.domElement);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0xbfdcf5);
	scene.fog = new THREE.Fog(0xbfdcf5, 30, 70);

	const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
	camera.position.set(0, 10, 12);

	const controls = new OrbitControls(camera, renderer.domElement);
	// a little behind the board, so the temple is in the first view too
	controls.target.set(0, 1.2, -3);
	controls.enableDamping = true;
	controls.minDistance = 5;
	controls.maxDistance = 45;
	// never below the ground
	controls.maxPolarAngle = Math.PI / 2.15;
	controls.autoRotate = !reducedMotion;
	controls.autoRotateSpeed = 0.4;
	// the first touch stops the slow spin, so the view stays where it was left
	controls.addEventListener('start', () => (controls.autoRotate = false));

	addLights(THREE, scene);
	addIsland(THREE, scene);
	addBoard(THREE, scene);
	addPieces(THREE, scene);
	addTrees(THREE, scene);
	const temple = addTemple(THREE, scene, options.libraryLabel);

	// the temple is the way into the library: a tap, not a drag, opens it
	const canvas = renderer.domElement;
	const raycaster = new THREE.Raycaster();
	const pointer = new THREE.Vector2();
	let pressed: { x: number; y: number } | null = null;
	const templeAt = (event: PointerEvent) => {
		const rect = canvas.getBoundingClientRect();
		pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
		raycaster.setFromCamera(pointer, camera);
		return raycaster.intersectObject(temple, true).length > 0;
	};
	const onPointerDown = (event: PointerEvent) => (pressed = { x: event.clientX, y: event.clientY });
	const onPointerUp = (event: PointerEvent) => {
		const tapped = pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 6;
		pressed = null;
		if (tapped && templeAt(event)) options.onLibrary();
	};
	const onPointerMove = (event: PointerEvent) => {
		if (event.pointerType === 'mouse' && !pressed) canvas.style.cursor = templeAt(event) ? 'pointer' : '';
	};
	canvas.addEventListener('pointerdown', onPointerDown);
	canvas.addEventListener('pointerup', onPointerUp);
	canvas.addEventListener('pointermove', onPointerMove);

	let framed = false;
	const resize = () => {
		const { clientWidth: width, clientHeight: height } = host;
		if (!width || !height) return;
		renderer.setSize(width, height);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		// the first view fits the whole board: a tall phone screen needs the camera further back
		if (!framed) {
			framed = true;
			camera.position.multiplyScalar(Math.max(1, 0.85 / camera.aspect));
		}
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();

	renderer.setAnimationLoop(() => {
		controls.update();
		renderer.render(scene, camera);
	});

	return {
		dispose() {
			renderer.setAnimationLoop(null);
			observer.disconnect();
			controls.dispose();
			canvas.removeEventListener('pointerdown', onPointerDown);
			canvas.removeEventListener('pointerup', onPointerUp);
			canvas.removeEventListener('pointermove', onPointerMove);
			scene.traverse((object) => {
				const mesh = object as Three.Mesh;
				mesh.geometry?.dispose();
				const material = mesh.material;
				if (Array.isArray(material)) material.forEach((item) => item.dispose());
				else material?.dispose();
			});
			renderer.dispose();
			renderer.domElement.remove();
		},
	};
}

function addLights(THREE: ThreeModule, scene: Three.Scene) {
	scene.add(new THREE.HemisphereLight(0xdfefff, 0x5a7a3a, 1.2));
	const sun = new THREE.DirectionalLight(0xfff3dd, 2.2);
	sun.position.set(8, 14, 6);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	const area = 12;
	Object.assign(sun.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 1, far: 40 });
	sun.shadow.bias = -0.0005;
	scene.add(sun);
}

function addIsland(THREE: ThreeModule, scene: Three.Scene) {
	const grass = new THREE.Mesh(
		new THREE.CylinderGeometry(18, 16, 1.2, 64),
		new THREE.MeshStandardMaterial({ color: 0x7fb562, roughness: 1 }),
	);
	grass.position.y = -0.75;
	grass.receiveShadow = true;
	scene.add(grass);

	const water = new THREE.Mesh(
		new THREE.CircleGeometry(120, 64),
		new THREE.MeshStandardMaterial({ color: 0x4f9fd1, roughness: 0.3, metalness: 0.1 }),
	);
	water.rotation.x = -Math.PI / 2;
	water.position.y = -1.2;
	scene.add(water);
}

function addBoard(THREE: ThreeModule, scene: Three.Scene) {
	const frame = new THREE.Mesh(
		new THREE.BoxGeometry(8 * SQUARE + 0.8, 0.3, 8 * SQUARE + 0.8),
		new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.6 }),
	);
	frame.position.y = -0.15;
	frame.castShadow = true;
	frame.receiveShadow = true;
	scene.add(frame);

	const square = new THREE.BoxGeometry(SQUARE, 0.06, SQUARE);
	const light = new THREE.MeshStandardMaterial({ color: LIGHT_SQUARE, roughness: 0.55 });
	const dark = new THREE.MeshStandardMaterial({ color: DARK_SQUARE, roughness: 0.55 });
	for (let file = 0; file < 8; file++) {
		for (let rank = 0; rank < 8; rank++) {
			const mesh = new THREE.Mesh(square, (file + rank) % 2 === 0 ? dark : light);
			const [x, z] = squareAt(file, rank);
			mesh.position.set(x, 0.03, z);
			mesh.receiveShadow = true;
			scene.add(mesh);
		}
	}
}

/** The centre of a square: files a–h run along x, ranks 1–8 from the near side (white) away. */
function squareAt(file: number, rank: number): [number, number] {
	return [(file - 3.5) * SQUARE, (3.5 - rank) * SQUARE];
}

function addPieces(THREE: ThreeModule, scene: Three.Scene) {
	const white = new THREE.MeshStandardMaterial({ color: WHITE_PIECE, roughness: 0.35 });
	const black = new THREE.MeshStandardMaterial({ color: BLACK_PIECE, roughness: 0.35 });
	const shapes = pieceShapes(THREE);
	const place = (type: string, file: number, rank: number, isWhite: boolean) => {
		const piece = shapes[type](isWhite ? white : black);
		const [x, z] = squareAt(file, rank);
		piece.position.set(x, 0.06, z);
		// knights face the other side
		if (type === 'n') piece.rotation.y = isWhite ? Math.PI : 0;
		scene.add(piece);
	};
	BACK_RANK.forEach((type, file) => {
		place(type, file, 0, true);
		place('p', file, 1, true);
		place('p', file, 6, false);
		place(type, file, 7, false);
	});
}

/** Staunton-style pieces turned like on a lathe; the knight's head is cut from a flat profile. */
function pieceShapes(THREE: ThreeModule): Record<string, (material: Three.Material) => Three.Group> {
	const turned = (points: [number, number][]) =>
		new THREE.LatheGeometry(
			points.map(([r, y]) => new THREE.Vector2(r, y)),
			48,
		);
	const base: [number, number][] = [
		[0, 0],
		[0.36, 0],
		[0.36, 0.08],
		[0.3, 0.12],
		[0.3, 0.16],
		[0.22, 0.2],
	];
	const body = {
		p: turned([...base, [0.13, 0.42], [0.2, 0.46], [0.2, 0.5], [0, 0.5]]),
		r: turned([...base, [0.2, 0.62], [0.26, 0.66], [0.26, 0.86], [0.18, 0.86], [0.18, 0.8], [0, 0.8]]),
		b: turned([...base, [0.12, 0.62], [0.2, 0.66], [0.2, 0.7], [0, 0.7]]),
		q: turned([...base, [0.13, 0.8], [0.24, 0.84], [0.24, 0.88], [0.15, 0.92], [0.24, 1.06], [0, 1.0]]),
		k: turned([...base, [0.14, 0.82], [0.25, 0.86], [0.25, 0.9], [0.17, 0.94], [0.21, 1.06], [0, 1.08]]),
		n: turned([...base, [0.2, 0.3], [0.24, 0.34], [0, 0.34]]),
	};
	const sphere = (radius: number) => new THREE.SphereGeometry(radius, 32, 16);
	const knightHead = (() => {
		const outline = new THREE.Shape();
		outline.moveTo(-0.18, 0);
		outline.lineTo(0.2, 0);
		outline.quadraticCurveTo(0.26, 0.3, 0.12, 0.48);
		outline.lineTo(0.3, 0.56);
		outline.quadraticCurveTo(0.34, 0.66, 0.24, 0.72);
		outline.lineTo(0.02, 0.8);
		outline.lineTo(-0.06, 0.9);
		outline.lineTo(-0.1, 0.78);
		outline.quadraticCurveTo(-0.28, 0.6, -0.18, 0);
		const geometry = new THREE.ExtrudeGeometry(outline, { depth: 0.22, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 });
		geometry.translate(0, 0, -0.11);
		return geometry;
	})();

	const group = (material: Three.Material, parts: [Three.BufferGeometry, number][]) => {
		const result = new THREE.Group();
		for (const [geometry, y] of parts) {
			const mesh = new THREE.Mesh(geometry, material);
			mesh.position.y = y;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			result.add(mesh);
		}
		return result;
	};
	const crossBar = new THREE.BoxGeometry(0.2, 0.06, 0.06);
	const crossPost = new THREE.BoxGeometry(0.06, 0.22, 0.06);

	return {
		p: (material) => group(material, [[body.p, 0], [sphere(0.15), 0.6]]),
		r: (material) => group(material, [[body.r, 0]]),
		b: (material) => group(material, [[body.b, 0], [sphere(0.15), 0.82], [sphere(0.05), 1.0]]),
		q: (material) => group(material, [[body.q, 0], [sphere(0.07), 1.06]]),
		k: (material) => group(material, [[body.k, 0], [crossPost, 1.18], [crossBar, 1.2]]),
		n: (material) => group(material, [[body.n, 0], [knightHead, 0.3]]),
	};
}

function addTrees(THREE: ThreeModule, scene: Three.Scene) {
	const trunk = new THREE.CylinderGeometry(0.12, 0.18, 1, 8);
	const crown = new THREE.ConeGeometry(0.8, 2, 10);
	const bark = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 });
	const leaves = new THREE.MeshStandardMaterial({ color: 0x3f7f3a, roughness: 0.9 });
	// a fixed ring, so the world looks the same on every visit
	const count = 22;
	for (let i = 0; i < count; i++) {
		const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.12;
		const distance = 9.5 + ((i * 7) % 5) * 1.3;
		const scale = 0.8 + ((i * 5) % 4) * 0.2;
		// leave room for the temple behind the black pieces
		if (Math.sin(angle) < -0.8) continue;
		const tree = new THREE.Group();
		const stem = new THREE.Mesh(trunk, bark);
		stem.position.y = 0.5;
		const top = new THREE.Mesh(crown, leaves);
		top.position.y = 1.8;
		for (const part of [stem, top]) {
			part.castShadow = true;
			tree.add(part);
		}
		tree.position.set(Math.cos(angle) * distance, -0.15, Math.sin(angle) * distance);
		tree.scale.setScalar(scale);
		scene.add(tree);
	}
}

/** The library: a small Greek temple behind the black pieces, with six columns, a pediment and a sign. */
function addTemple(THREE: ThreeModule, scene: Three.Scene, label: string): Three.Group {
	const marble = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.45 });
	const fluted = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.45, flatShading: true });
	const roofMaterial = new THREE.MeshStandardMaterial({ color: 0xa4502e, roughness: 0.8 });
	const temple = new THREE.Group();
	const add = (mesh: Three.Mesh, x: number, y: number, z: number) => {
		mesh.position.set(x, y, z);
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		temple.add(mesh);
		return mesh;
	};

	// three steps up to the floor
	for (let step = 0; step < 3; step++) {
		add(new THREE.Mesh(new THREE.BoxGeometry(7.4 - step * 0.5, 0.25, 5 - step * 0.5), marble), 0, 0.125 + step * 0.25, 0);
	}
	// six columns in front, four behind
	const column = new THREE.CylinderGeometry(0.26, 0.32, 3.2, 16);
	const capital = new THREE.BoxGeometry(0.75, 0.18, 0.75);
	for (const [z, count] of [[1.6, 6], [-1.6, 4]] as const) {
		for (let i = 0; i < count; i++) {
			const x = (i - (count - 1) / 2) * (count === 6 ? 1.15 : 1.9);
			add(new THREE.Mesh(column, fluted), x, 0.75 + 1.6, z);
			add(new THREE.Mesh(capital, marble), x, 0.75 + 3.29, z);
		}
	}
	// the dark doorway inside, between the columns
	add(new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.2, 2.6), new THREE.MeshStandardMaterial({ color: 0x3a2c1c, roughness: 1 })), 0, 2.35, -0.2);
	const doorway = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.3), new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0x8a5a20, roughness: 1 }));
	add(doorway, 0, 1.9, 1.11);
	// the beam and the triangular pediment
	add(new THREE.Mesh(new THREE.BoxGeometry(7, 0.45, 4.4), marble), 0, 4.6, 0);
	const gable = new THREE.Shape();
	gable.moveTo(-3.6, 0);
	gable.lineTo(3.6, 0);
	gable.lineTo(0, 1.1);
	gable.closePath();
	const pediment = new THREE.ExtrudeGeometry(gable, { depth: 4.6, bevelEnabled: false });
	pediment.translate(0, 0, -2.3);
	add(new THREE.Mesh(pediment, roofMaterial), 0, 4.82, 0);

	// the sign on the beam
	const canvas = document.createElement('canvas');
	canvas.width = 512;
	canvas.height = 64;
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#f1ece2';
	context.fillRect(0, 0, 512, 64);
	context.fillStyle = '#5a4630';
	context.font = '700 40px Georgia, "Times New Roman", serif';
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.fillText(label.toUpperCase(), 256, 34, 480);
	const sign = new THREE.CanvasTexture(canvas);
	sign.colorSpace = THREE.SRGBColorSpace;
	const plate = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.5), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.5 }));
	plate.position.set(0, 4.6, 2.21);
	temple.add(plate);

	// behind the black pieces, facing the board
	temple.position.set(0, -0.15, -12.5);
	scene.add(temple);
	return temple;
}
