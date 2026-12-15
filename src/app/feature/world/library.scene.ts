import type * as Three from 'three';

type ThreeModule = typeof Three;

/** One door of the library: a theory lesson. */
export interface LibraryDoor {
	slug: string;
	title: string;
	/** The reader passed the lesson's self-check: a golden laurel on the plaque. */
	passed: boolean;
}

export interface LibraryScene {
	dispose(): void;
}

export interface LibraryOptions {
	doors: LibraryDoor[];
	/** The inscription over the far end, e.g. "Library". */
	heading: string;
	reducedMotion: boolean;
	onOpen(slug: string): void;
}

/** Half the corridor's width: the doors are set in the walls at ±HALF_WIDTH. */
const HALF_WIDTH = 3.5;
const HEIGHT = 6.5;
/** From one door to the next along a wall. */
const SPACING = 3.6;
const DOOR_WIDTH = 1.5;
const DOOR_HEIGHT = 2.9;
const EYE = 1.7;
const MARBLE = 0xf1ece2;
const STONE = 0xe3d8c3;
const GOLD = 0xc9a24a;
const TERRACOTTA = 0xa4502e;
const WOOD = 0x6e4426;

/**
 * The Library of the World: a long Greek hall of marble with Doric columns and a door to every
 * theory lesson, left and right, in the order of the Theory page. Walk with the wheel, the arrow
 * keys or W/S, or by dragging up and down on a touch screen; drag sideways to look around; click a
 * door to open its lesson.
 */
export async function createLibrary(host: HTMLElement, options: LibraryOptions): Promise<LibraryScene> {
	const THREE = await import('three');
	const perSide = Math.ceil(options.doors.length / 2);
	/** The far end of the hall; the entrance is at z = 0 and the hall runs towards −z. */
	const end = -(perSide * SPACING + 6);

	const renderer = new THREE.WebGLRenderer({ antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.domElement.style.display = 'block';
	renderer.domElement.style.touchAction = 'none';
	host.append(renderer.domElement);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x2a2118);
	scene.fog = new THREE.Fog(0x2a2118, 14, 42);

	const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 120);
	camera.rotation.order = 'YXZ';

	const textures: Three.Texture[] = [];
	const texture = (canvas: HTMLCanvasElement) => {
		const result = new THREE.CanvasTexture(canvas);
		result.colorSpace = THREE.SRGBColorSpace;
		result.anisotropy = renderer.capabilities.getMaxAnisotropy();
		textures.push(result);
		return result;
	};

	addLights(THREE, scene, end);
	addHall(THREE, scene, end, texture);
	const doors = addDoors(THREE, scene, options.doors, texture);
	addFarEnd(THREE, scene, end, options.heading, texture);

	// walking: the eye stays on the hall's axis, between the entrance and the far end
	const walk = { z: 1.5, yaw: 0, pitch: 0, speed: 0 };
	const minZ = end + 3;
	const maxZ = 2;
	const move = (step: number) => {
		walk.z = Math.min(maxZ, Math.max(minZ, walk.z - Math.cos(walk.yaw) * step));
	};

	const held = new Set<string>();
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
		const key = event.key.toLowerCase();
		if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 's', 'a', 'd'].includes(key)) {
			held.add(key);
			event.preventDefault();
		}
	};
	const onKeyUp = (event: KeyboardEvent) => held.delete(event.key.toLowerCase());
	window.addEventListener('keydown', onKeyDown);
	window.addEventListener('keyup', onKeyUp);

	const canvas = renderer.domElement;
	const pointer = new THREE.Vector2();
	const raycaster = new THREE.Raycaster();
	let drag: { x: number; y: number; moved: number; touch: boolean } | null = null;
	let hovered: Three.Mesh | null = null;

	const doorAt = (event: PointerEvent): Three.Mesh | null => {
		const rect = canvas.getBoundingClientRect();
		pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
		raycaster.setFromCamera(pointer, camera);
		const hit = raycaster.intersectObjects(doors, false)[0];
		// only doors close enough to reach
		return hit && hit.distance < 16 ? (hit.object as Three.Mesh) : null;
	};
	const hover = (door: Three.Mesh | null) => {
		if (hovered === door) return;
		if (hovered) (hovered.material as Three.MeshStandardMaterial).emissive.setHex(0x000000);
		hovered = door;
		if (door) (door.material as Three.MeshStandardMaterial).emissive.setHex(0x3a2a10);
		canvas.style.cursor = door ? 'pointer' : drag ? 'grabbing' : 'grab';
	};

	const onPointerDown = (event: PointerEvent) => {
		drag = { x: event.clientX, y: event.clientY, moved: 0, touch: event.pointerType !== 'mouse' };
		canvas.setPointerCapture(event.pointerId);
	};
	const onPointerMove = (event: PointerEvent) => {
		if (!drag) {
			if (event.pointerType === 'mouse') hover(doorAt(event));
			return;
		}
		const dx = event.clientX - drag.x;
		const dy = event.clientY - drag.y;
		drag.x = event.clientX;
		drag.y = event.clientY;
		drag.moved += Math.abs(dx) + Math.abs(dy);
		walk.yaw += dx * 0.004;
		// on a touch screen, dragging up walks forward; with a mouse it looks up and down
		if (drag.touch) move(-dy * 0.04);
		else walk.pitch = Math.max(-0.5, Math.min(0.5, walk.pitch + dy * 0.003));
	};
	const onPointerUp = (event: PointerEvent) => {
		const tapped = drag && drag.moved < 6;
		drag = null;
		if (!tapped) return;
		const door = doorAt(event);
		if (door) options.onOpen(String(door.userData['slug']));
	};
	const onWheel = (event: WheelEvent) => {
		event.preventDefault();
		move(-event.deltaY * 0.01);
	};
	canvas.style.cursor = 'grab';
	canvas.addEventListener('pointerdown', onPointerDown);
	canvas.addEventListener('pointermove', onPointerMove);
	canvas.addEventListener('pointerup', onPointerUp);
	canvas.addEventListener('pointercancel', () => (drag = null));
	canvas.addEventListener('wheel', onWheel, { passive: false });

	const resize = () => {
		const { clientWidth: width, clientHeight: height } = host;
		if (!width || !height) return;
		renderer.setSize(width, height);
		camera.aspect = width / height;
		// a narrow phone sees more of the walls with a wider lens
		camera.fov = camera.aspect < 0.8 ? 75 : 60;
		camera.updateProjectionMatrix();
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();

	const clock = new THREE.Clock();
	renderer.setAnimationLoop(() => {
		const dt = Math.min(clock.getDelta(), 0.1);
		const forward = (held.has('arrowup') || held.has('w') ? 1 : 0) - (held.has('arrowdown') || held.has('s') ? 1 : 0);
		const turn = (held.has('arrowright') || held.has('d') ? 1 : 0) - (held.has('arrowleft') || held.has('a') ? 1 : 0);
		if (forward) move(forward * 5 * dt);
		walk.yaw -= turn * 1.6 * dt;
		// a gentle sway while walking, unless motion is reduced
		const bob = options.reducedMotion || !forward ? 0 : Math.sin(clock.elapsedTime * 9) * 0.03;
		camera.position.set(0, EYE + bob, walk.z);
		camera.rotation.set(walk.pitch, walk.yaw, 0);
		renderer.render(scene, camera);
	});

	return {
		dispose() {
			renderer.setAnimationLoop(null);
			observer.disconnect();
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			scene.traverse((object) => {
				const mesh = object as Three.Mesh;
				mesh.geometry?.dispose();
				const material = mesh.material;
				if (Array.isArray(material)) material.forEach((item) => item.dispose());
				else material?.dispose();
			});
			textures.forEach((item) => item.dispose());
			renderer.dispose();
			renderer.domElement.remove();
		},
	};
}

function addLights(THREE: ThreeModule, scene: Three.Scene, end: number) {
	scene.add(new THREE.HemisphereLight(0xfff1d6, 0x6b5434, 1.1));
	// warm lamps along the ceiling, every few doors
	for (let z = -2; z > end; z -= SPACING * 3) {
		const lamp = new THREE.PointLight(0xffd8a0, 14, 16, 1.6);
		lamp.position.set(0, HEIGHT - 1, z);
		scene.add(lamp);
	}
}

function addHall(THREE: ThreeModule, scene: Three.Scene, end: number, texture: (canvas: HTMLCanvasElement) => Three.Texture) {
	const length = -end + 4;
	const middle = end / 2 + 2;

	// the floor: large marble slabs in two tones
	const floorTexture = texture(marbleTiles());
	floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping;
	floorTexture.repeat.set(HALF_WIDTH, length / 2);
	const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, length), new THREE.MeshStandardMaterial({ map: floorTexture, roughness: 0.25 }));
	floor.rotation.x = -Math.PI / 2;
	floor.position.z = middle;
	scene.add(floor);

	// a red runner down the middle, as in a temple
	const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.6, length - 2), new THREE.MeshStandardMaterial({ color: TERRACOTTA, roughness: 0.9 }));
	runner.rotation.x = -Math.PI / 2;
	runner.position.set(0, 0.005, middle);
	scene.add(runner);

	const wallMaterial = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.8 });
	for (const side of [-1, 1]) {
		const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, HEIGHT), wallMaterial);
		wall.rotation.y = side * -Math.PI / 2;
		wall.position.set(side * HALF_WIDTH, HEIGHT / 2, middle);
		scene.add(wall);
	}

	// the Greek key frieze along the top of both walls
	const frieze = texture(meander());
	frieze.wrapS = THREE.RepeatWrapping;
	frieze.repeat.set(length / 1.2, 1);
	for (const side of [-1, 1]) {
		const band = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.6), new THREE.MeshStandardMaterial({ map: frieze, roughness: 0.6 }));
		band.rotation.y = side * -Math.PI / 2;
		band.position.set(side * (HALF_WIDTH - 0.01), HEIGHT - 0.7, middle);
		scene.add(band);
	}

	// coffered ceiling: a dark blue vault crossed by stone beams
	const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, length), new THREE.MeshStandardMaterial({ color: 0x1f3a63, roughness: 0.9 }));
	ceiling.rotation.x = Math.PI / 2;
	ceiling.position.set(0, HEIGHT, middle);
	scene.add(ceiling);
	const beam = new THREE.BoxGeometry(HALF_WIDTH * 2, 0.35, 0.35);
	const beamMaterial = new THREE.MeshStandardMaterial({ color: MARBLE, roughness: 0.6 });
	for (let z = 1; z > end; z -= SPACING / 2) {
		const piece = new THREE.Mesh(beam, beamMaterial);
		piece.position.set(0, HEIGHT - 0.17, z);
		scene.add(piece);
	}

	// Doric columns along both walls, halfway between the doors (the doors are at -2.8, -6.4 …)
	const column = doricColumn(THREE);
	for (let z = -1; z > end + 1; z -= SPACING) {
		for (const side of [-1, 1]) {
			const piece = column.clone();
			piece.position.set(side * (HALF_WIDTH - 0.5), 0, z);
			scene.add(piece);
		}
	}

	// the entrance wall behind the visitor, with a bright doorway to the island
	const back = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, HEIGHT), wallMaterial);
	back.rotation.y = Math.PI;
	back.position.set(0, HEIGHT / 2, 4);
	scene.add(back);
	const daylight = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), new THREE.MeshBasicMaterial({ color: 0xcfe6fa }));
	daylight.rotation.y = Math.PI;
	daylight.position.set(0, 1.8, 3.99);
	scene.add(daylight);
}

function doricColumn(THREE: ThreeModule): Three.Group {
	const material = new THREE.MeshStandardMaterial({ color: MARBLE, roughness: 0.45, flatShading: true });
	const column = new THREE.Group();
	const parts: [Three.BufferGeometry, number][] = [
		[new THREE.BoxGeometry(0.9, 0.2, 0.9), 0.1],
		// 20 flat faces read as flutes
		[new THREE.CylinderGeometry(0.3, 0.36, HEIGHT - 1.1, 20), (HEIGHT - 1.1) / 2 + 0.2],
		[new THREE.CylinderGeometry(0.42, 0.3, 0.25, 20), HEIGHT - 0.78],
		[new THREE.BoxGeometry(0.95, 0.22, 0.95), HEIGHT - 0.55],
	];
	for (const [geometry, y] of parts) {
		const mesh = new THREE.Mesh(geometry, material);
		mesh.position.y = y;
		column.add(mesh);
	}
	return column;
}

/** The doors: left wall first, then right, in the order of the lessons. Returns the clickable panels. */
function addDoors(
	THREE: ThreeModule,
	scene: Three.Scene,
	doors: LibraryDoor[],
	texture: (canvas: HTMLCanvasElement) => Three.Texture,
): Three.Mesh[] {
	const panels: Three.Mesh[] = [];
	const frameMaterial = new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.35, metalness: 0.6 });
	const stoneMaterial = new THREE.MeshStandardMaterial({ color: MARBLE, roughness: 0.5 });
	const post = new THREE.BoxGeometry(0.16, DOOR_HEIGHT + 0.1, 0.2);
	const lintel = new THREE.BoxGeometry(DOOR_WIDTH + 0.5, 0.2, 0.24);
	const panel = new THREE.BoxGeometry(DOOR_WIDTH, DOOR_HEIGHT, 0.08);
	const pediment = (() => {
		const shape = new THREE.Shape();
		shape.moveTo(-(DOOR_WIDTH + 0.6) / 2, 0);
		shape.lineTo((DOOR_WIDTH + 0.6) / 2, 0);
		shape.lineTo(0, 0.55);
		shape.closePath();
		const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
		geometry.translate(0, 0, -0.1);
		return geometry;
	})();
	const studGeometry = new THREE.SphereGeometry(0.035, 8, 6);

	doors.forEach((door, index) => {
		// pairs face each other: 0 left, 1 right, 2 left …
		const side = index % 2 === 0 ? -1 : 1;
		const z = -(Math.floor(index / 2) * SPACING + SPACING / 2 + 1);
		const group = new THREE.Group();
		group.position.set(side * (HALF_WIDTH - 0.06), 0, z);
		// the door faces the hall
		group.rotation.y = side * -Math.PI / 2;

		const wood = new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.6 });
		const leaf = new THREE.Mesh(panel, wood);
		leaf.position.y = DOOR_HEIGHT / 2;
		leaf.userData['slug'] = door.slug;
		group.add(leaf);
		panels.push(leaf);

		// bronze studs in rows, as on old temple doors
		for (let row = 0; row < 4; row++) {
			for (const x of [-0.4, 0, 0.4]) {
				const stud = new THREE.Mesh(studGeometry, frameMaterial);
				stud.position.set(x, 0.55 + row * 0.62, 0.05);
				group.add(stud);
			}
		}

		for (const x of [-(DOOR_WIDTH / 2 + 0.08), DOOR_WIDTH / 2 + 0.08]) {
			const side = new THREE.Mesh(post, frameMaterial);
			side.position.set(x, DOOR_HEIGHT / 2, 0.02);
			group.add(side);
		}
		const top = new THREE.Mesh(lintel, stoneMaterial);
		top.position.set(0, DOOR_HEIGHT + 0.1, 0.03);
		group.add(top);

		// the plaque with the lesson's title, then the pediment above it
		const plaque = new THREE.Mesh(
			new THREE.PlaneGeometry(DOOR_WIDTH + 0.5, 0.75),
			new THREE.MeshStandardMaterial({ map: texture(plaqueCanvas(door, index + 1)), roughness: 0.5 }),
		);
		plaque.position.set(0, DOOR_HEIGHT + 0.6, 0.06);
		group.add(plaque);
		const roof = new THREE.Mesh(pediment, stoneMaterial);
		roof.position.set(0, DOOR_HEIGHT + 1.0, 0.03);
		group.add(roof);

		scene.add(group);
	});
	return panels;
}

function addFarEnd(THREE: ThreeModule, scene: Three.Scene, end: number, heading: string, texture: (canvas: HTMLCanvasElement) => Three.Texture) {
	const wall = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, HEIGHT), new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.8 }));
	wall.position.set(0, HEIGHT / 2, end);
	scene.add(wall);

	const inscription = new THREE.Mesh(
		new THREE.PlaneGeometry(5, 1),
		new THREE.MeshStandardMaterial({ map: texture(inscriptionCanvas(heading)), roughness: 0.5 }),
	);
	inscription.position.set(0, HEIGHT - 1.6, end + 0.02);
	scene.add(inscription);

	// a golden king on a marble pedestal keeps watch at the end of the hall
	const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), new THREE.MeshStandardMaterial({ color: MARBLE, roughness: 0.4 }));
	pedestal.position.set(0, 0.6, end + 1.6);
	scene.add(pedestal);
	const gold = new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.25, metalness: 0.8 });
	const profile = [
		[0, 0],
		[0.5, 0],
		[0.5, 0.15],
		[0.38, 0.25],
		[0.22, 0.4],
		[0.18, 1.3],
		[0.34, 1.38],
		[0.34, 1.44],
		[0.24, 1.5],
		[0.3, 1.7],
		[0, 1.74],
	].map(([r, y]) => new THREE.Vector2(r, y));
	const king = new THREE.Group();
	king.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 40), gold));
	const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.1), gold);
	post.position.y = 1.92;
	const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.1), gold);
	bar.position.y = 1.96;
	king.add(post, bar);
	king.position.set(0, 1.2, end + 1.6);
	scene.add(king);
	const glow = new THREE.PointLight(0xffe2a8, 10, 8, 1.6);
	glow.position.set(0, 4, end + 3);
	scene.add(glow);
}

/** The plaque over a door: its number in Greek style and the lesson title on marble with a gold rim. */
function plaqueCanvas(door: LibraryDoor, number: number): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = 640;
	canvas.height = 256;
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#f4efe4';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.strokeStyle = door.passed ? '#b8892c' : '#8a7a5c';
	context.lineWidth = 12;
	context.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

	context.fillStyle = '#7a6a4c';
	context.font = '600 30px Georgia, "Times New Roman", serif';
	context.textAlign = 'center';
	context.fillText(roman(number), canvas.width / 2, 52);

	context.fillStyle = '#2b2218';
	context.font = '700 40px Georgia, "Times New Roman", serif';
	const lines = wrap(context, door.title, canvas.width - 90).slice(0, 3);
	const top = 112 + (3 - lines.length) * 22;
	lines.forEach((line, i) => context.fillText(line, canvas.width / 2, top + i * 46));

	if (door.passed) {
		// a laurel: two arcs of leaves meeting at the bottom
		context.fillStyle = '#b8892c';
		for (const side of [-1, 1]) {
			for (let i = 0; i < 6; i++) {
				const angle = Math.PI / 2 + side * (0.35 + i * 0.22);
				const x = 62 + Math.cos(angle) * 34 * -side + (side > 0 ? 0 : 0);
				const y = 200 - Math.sin(angle) * 34;
				context.beginPath();
				context.ellipse(side > 0 ? canvas.width - x : x, y, 9, 4, angle, 0, Math.PI * 2);
				context.fill();
			}
		}
	}
	return canvas;
}

function inscriptionCanvas(text: string): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = 1000;
	canvas.height = 200;
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#efe7d6';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.strokeStyle = '#b8892c';
	context.lineWidth = 10;
	context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
	context.fillStyle = '#3a2c1c';
	context.font = '700 92px Georgia, "Times New Roman", serif';
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	context.fillText(text.toUpperCase(), canvas.width / 2, canvas.height / 2 + 4, canvas.width - 80);
	return canvas;
}

/** One tile of the floor: four slabs, two light and two grey-veined. */
function marbleTiles(): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 256;
	const context = canvas.getContext('2d')!;
	const colors = ['#f3efe6', '#d9d3c7', '#d9d3c7', '#f3efe6'];
	colors.forEach((color, i) => {
		context.fillStyle = color;
		context.fillRect((i % 2) * 128, Math.floor(i / 2) * 128, 128, 128);
	});
	// a few fixed veins, so the floor looks the same every time
	context.strokeStyle = 'rgba(120, 110, 95, 0.25)';
	context.lineWidth = 2;
	for (const [x1, y1, x2, y2] of [
		[10, 30, 120, 90],
		[140, 20, 250, 110],
		[20, 160, 110, 250],
		[150, 140, 240, 230],
	]) {
		context.beginPath();
		context.moveTo(x1, y1);
		context.quadraticCurveTo((x1 + x2) / 2 + 20, (y1 + y2) / 2 - 20, x2, y2);
		context.stroke();
	}
	context.strokeStyle = 'rgba(90, 80, 70, 0.35)';
	context.strokeRect(0, 0, 256, 256);
	return canvas;
}

/** One repeat of the Greek key (meander), gold on terracotta. */
function meander(): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = 128;
	canvas.height = 64;
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#a4502e';
	context.fillRect(0, 0, 128, 64);
	context.strokeStyle = '#e2c27a';
	context.lineWidth = 7;
	context.lineCap = 'square';
	context.beginPath();
	// a square spiral, then the link to the next one
	const path: [number, number][] = [
		[4, 56],
		[4, 8],
		[60, 8],
		[60, 44],
		[24, 44],
		[24, 24],
		[42, 24],
		[42, 32],
	];
	path.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
	context.moveTo(4, 56);
	context.lineTo(128, 56);
	context.stroke();
	context.beginPath();
	path.forEach(([x, y], i) => (i ? context.lineTo(x + 64, y) : context.moveTo(x + 64, y)));
	context.stroke();
	return canvas;
}

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/)) {
		const next = line ? `${line} ${word}` : word;
		if (context.measureText(next).width > width && line) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	if (line) lines.push(line);
	if (lines.length > 3) lines[2] = `${lines[2].replace(/\s*\S+$/, '')}…`;
	return lines;
}

function roman(value: number): string {
	const numerals: [number, string][] = [
		[50, 'L'],
		[40, 'XL'],
		[10, 'X'],
		[9, 'IX'],
		[5, 'V'],
		[4, 'IV'],
		[1, 'I'],
	];
	let result = '';
	for (const [amount, numeral] of numerals) {
		while (value >= amount) {
			result += numeral;
			value -= amount;
		}
	}
	return result;
}
