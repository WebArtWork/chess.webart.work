import type * as Three from 'three';

type ThreeModule = typeof Three;

export interface TempleLesson {
	slug: string;
	title: string;
	passed: boolean;
	accent: number;
	/** The master whose ideas the lesson follows: a statue of them stands in the room. */
	master?: string;
}

export type WalkMode = 'paused' | 'locked' | 'drag';

export interface WorldScene {
	enter(): void;
	dispose(): void;
}

interface WorldOptions {
	lessons: TempleLesson[];
	heading: string;
	onMode(mode: WalkMode): void;
	onRoom(slug: string | null): void;
	onOpen(slug: string): void;
}

const HALL = 3.75;
/** How far each lesson room reaches out from the hall. */
const DEPTH = 9;
/** The width of each lesson room along the hall, which is also the step from door to door. */
const BAY = 8;
const HEIGHT = 5.6;
const DOOR = 2.35;
const FRONT = 7;
const EYE = 1.68;
const RADIUS = 0.25;
// a little faster, since the hall got longer with the bigger rooms
const SPEED = 5.5;
const MOVEMENT = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];

export async function createWorld(host: HTMLElement, options: WorldOptions): Promise<WorldScene> {
	const THREE = await import('three');
	const renderer = new THREE.WebGLRenderer({ antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
	const canvas = renderer.domElement;
	canvas.style.display = 'block';
	canvas.style.touchAction = 'none';
	canvas.tabIndex = -1;
	canvas.style.outline = 'none';
	host.append(canvas);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x30241e);
	scene.fog = new THREE.FogExp2(0x30241e, 0.037);

	const camera = new THREE.PerspectiveCamera(65, 1, 0.05, 65);
	camera.position.set(0, EYE, 5.6);
	camera.rotation.order = 'YXZ';

	const temple = buildTemple(THREE, scene, options);
	const held = new Set<string>();
	const events = new AbortController();
	const listener = { signal: events.signal };
	let mode: WalkMode = 'paused';
	let dragging = false;
	let room: string | null = null;

	const setMode = (next: WalkMode) => {
		if (mode === next) return;
		held.clear();
		dragging = false;
		mode = next;
		options.onMode(mode);
	};
	const enter = () => {
		canvas.focus({ preventScroll: true });
		if (!canvas.requestPointerLock) {
			setMode('drag');
			return;
		}
		try {
			Promise.resolve(canvas.requestPointerLock()).catch(() => {
				if (!events.signal.aborted && document.activeElement === canvas) setMode('drag');
			});
		} catch {
			setMode('drag');
		}
	};
	document.addEventListener('pointerlockchange', () => {
		if (document.pointerLockElement === canvas) setMode('locked');
		else if (mode === 'locked') setMode('paused');
	}, listener);
	document.addEventListener('pointerlockerror', () => {
		if (document.activeElement === canvas) setMode('drag');
	}, listener);
	window.addEventListener('keydown', (event) => {
		if (mode === 'paused' || event.altKey || event.ctrlKey || event.metaKey) return;
		if (MOVEMENT.includes(event.code)) {
			held.add(event.code);
			event.preventDefault();
		}
		if (event.code === 'Escape' && mode === 'drag') setMode('paused');
		if (event.code === 'KeyE' && room && !event.repeat) {
			event.preventDefault();
			options.onOpen(room);
		}
	}, listener);
	window.addEventListener('keyup', (event) => held.delete(event.code), listener);
	window.addEventListener('blur', () => held.clear(), listener);
	canvas.addEventListener('blur', () => {
		if (mode === 'drag') setMode('paused');
	}, listener);
	canvas.addEventListener('pointerdown', (event) => {
		if (mode !== 'drag' || event.button !== 0) return;
		dragging = true;
		canvas.setPointerCapture(event.pointerId);
	}, listener);
	canvas.addEventListener('lostpointercapture', () => (dragging = false), listener);
	document.addEventListener('mousemove', (event) => {
		if (mode !== 'locked' && !dragging) return;
		needsRender = true;
		camera.rotation.y -= event.movementX * 0.0024;
		camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - event.movementY * 0.0024, -1.45, 1.45);
	}, listener);

	let needsRender = true;
	const resize = () => {
		const { clientWidth: width, clientHeight: height } = host;
		if (!width || !height) return;
		renderer.setSize(width, height);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		needsRender = true;
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();

	let previous = 0;
	renderer.setAnimationLoop((time) => {
		const dt = Math.min((time - previous) / 1000, 0.05);
		previous = time;
		const forward = Number(held.has('KeyW')) - Number(held.has('KeyS'));
		const right = Number(held.has('KeyD')) - Number(held.has('KeyA'));
		const { x, z } = camera.position;
		if (forward || right) {
			needsRender = true;
			const yaw = camera.rotation.y;
			const travel = (SPEED * dt) / Math.hypot(forward, right);
			const dx = (right * Math.cos(yaw) - forward * Math.sin(yaw)) * travel;
			const dz = (-forward * Math.cos(yaw) - right * Math.sin(yaw)) * travel;
			// Test axes independently so walking at an angle slides along the stone.
			if (!temple.blocked(x + dx, z)) camera.position.x += dx;
			if (!temple.blocked(camera.position.x, z + dz)) camera.position.z += dz;
		}
		const nextRoom = temple.roomAt(camera.position.x, camera.position.z);
		if (room !== nextRoom) {
			room = nextRoom;
			options.onRoom(room);
		}
		if (needsRender) {
			renderer.render(scene, camera);
			needsRender = false;
		}
	});

	return {
		enter,
		dispose() {
			events.abort();
			if (document.pointerLockElement === canvas) document.exitPointerLock();
			observer.disconnect();
			renderer.setAnimationLoop(null);
			temple.dispose();
			renderer.dispose();
			canvas.remove();
		},
	};
}

function buildTemple(THREE: ThreeModule, scene: Three.Scene, options: WorldOptions) {
	const rows = Math.ceil(options.lessons.length / 2);
	const back = -rows * BAY;
	const middle = (FRONT + back) / 2;
	const length = FRONT - back;
	const hallWidth = HALL * 2;
	const geometry = new THREE.BoxGeometry(1, 1, 1);
	const resources = new Set<Three.Material | Three.BufferGeometry | Three.Texture>([geometry]);
	const walls: { x: number; z: number; width: number; depth: number }[] = [];

	const texture = (canvas: HTMLCanvasElement, xRepeat = 1, yRepeat = 1) => {
		const map = new THREE.CanvasTexture(canvas);
		map.colorSpace = THREE.SRGBColorSpace;
		map.wrapS = map.wrapT = THREE.RepeatWrapping;
		map.repeat.set(xRepeat, yRepeat);
		map.anisotropy = 4;
		resources.add(map);
		return map;
	};
	const material = (color: number, map: Three.Texture | null = null) => {
		const result = new THREE.MeshStandardMaterial({ color, map, roughness: 0.86 });
		resources.add(result);
		return result;
	};
	const limestone = material(0xbda78b);
	const marble = material(0xf0dcc0);
	const shadowStone = material(0x75614c);
	const red = material(0x873c29);
	const blue = new THREE.MeshBasicMaterial({ color: 0x252e3a });
	resources.add(blue);
	const gold = material(0xc58d46);
	const ivory = material(0xecd5ae);
	const dark = material(0x3c2922);
	const floor = material(0xc5b49a, texture(marbleTiles(), hallWidth / 2, length / 2));
	const roomFloor = material(0xbaa48c, texture(marbleTiles(), DEPTH / 2, BAY / 2));
	const frieze = texture(meander());
	const friezeMaterial = material(0xffffff, frieze);
	const roomAccents = new Map<number, Three.Material>();
	const flame = new THREE.MeshBasicMaterial({ color: 0xffb24b });
	resources.add(flame);

	const mesh = (shape: Three.BufferGeometry, surface: Three.Material, x: number, y: number, z: number, parent: Three.Object3D = scene) => {
		const object = new THREE.Mesh(shape, surface);
		object.position.set(x, y, z);
		parent.add(object);
		return object;
	};
	const box = (surface: Three.Material, x: number, y: number, z: number, width: number, height: number, depth: number, parent: Three.Object3D = scene) => {
		const object = mesh(geometry, surface, x, y, z, parent);
		object.scale.set(width, height, depth);
		return object;
	};
	const wall = (x: number, z: number, width: number, depth: number) => {
		walls.push({ x, z, width, depth });
		box(limestone, x, HEIGHT / 2, z, width, HEIGHT, depth);
		box(shadowStone, x, 0.15, z, width + 0.08, 0.3, depth + 0.08);
	};
	const plane = new THREE.PlaneGeometry(1, 1);
	resources.add(plane);
	const panel = (surface: Three.Material, x: number, y: number, z: number, width: number, height: number, yaw: number) => {
		const object = mesh(plane, surface, x, y, z);
		object.scale.set(width, height, 1);
		object.rotation.y = yaw;
		return object;
	};
	const shaftSegments = 100;
	const fluted = new THREE.CylinderGeometry(0.23, 0.32, 4.28, shaftSegments, 1, true);
	const position = fluted.attributes['position'];
	for (let i = 0; i < position.count; i++) {
		const fluteSegment = (i % (shaftSegments + 1)) % 5;
		const inset = fluteSegment > 0 && fluteSegment < 4 ? 0.9 : 1;
		position.setX(i, position.getX(i) * inset);
		position.setZ(i, position.getZ(i) * inset);
	}
	fluted.computeVertexNormals();
	resources.add(fluted);
	const pediment = new THREE.Shape();
	pediment.moveTo(-1.55, 0);
	pediment.lineTo(1.55, 0);
	pediment.lineTo(0, 0.48);
	pediment.closePath();
	const gable = new THREE.ExtrudeGeometry(pediment, { depth: 0.09, bevelEnabled: false });
	const bowl = new THREE.CylinderGeometry(0.25, 0.1, 0.17, 16);
	const ember = new THREE.ConeGeometry(0.12, 0.36, 8);
	const urn = new THREE.LatheGeometry([[0, 0], [0.14, 0], [0.14, 0.05], [0.24, 0.32], [0.17, 0.47], [0.1, 0.51], [0.1, 0.59], [0.15, 0.6], [0.15, 0.65]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
	// a robed marble figure: a stylised statue, not a portrait of anyone
	const robe = new THREE.LatheGeometry(
		[[0, 0], [0.42, 0], [0.4, 0.15], [0.33, 0.8], [0.27, 1.25], [0.3, 1.55], [0.27, 1.68], [0.12, 1.76], [0.09, 1.84], [0, 1.84]].map(([r, y]) => new THREE.Vector2(r, y)),
		32,
	);
	const head = new THREE.SphereGeometry(0.17, 24, 16);
	const arm = new THREE.CylinderGeometry(0.065, 0.075, 0.72, 12);
	const king = new THREE.LatheGeometry(
		[[0, 0], [0.09, 0], [0.09, 0.03], [0.05, 0.06], [0.035, 0.2], [0.07, 0.23], [0.05, 0.26], [0.06, 0.3], [0, 0.31]].map(([r, y]) => new THREE.Vector2(r, y)),
		16,
	);
	for (const shape of [gable, bowl, ember, urn, robe, head, arm, king]) resources.add(shape);
	const statue = (name: string, x: number, z: number, yaw: number) => {
		const figure = new THREE.Group();
		figure.position.set(x, 0, z);
		figure.rotation.y = yaw;
		scene.add(figure);
		box(shadowStone, 0, 0.1, 0, 1.3, 0.2, 1.3, figure);
		box(marble, 0, 0.55, 0, 1.05, 0.7, 1.05, figure);
		box(ivory, 0, 0.95, 0, 1.15, 0.1, 1.15, figure);
		mesh(robe, marble, 0, 1.0, 0, figure);
		mesh(head, marble, 0, 3.0, 0, figure);
		// one arm hangs down, the other holds a king out towards the visitor
		const down = mesh(arm, marble, -0.33, 2.2, 0, figure);
		down.rotation.z = -0.12;
		const out = mesh(arm, marble, 0.3, 2.3, 0.25, figure);
		out.rotation.x = Math.PI / 2.6;
		mesh(king, gold, 0.3, 2.42, 0.6, figure);
		// the name on the pedestal, facing the visitor
		const plate = mesh(plane, material(0xffffff, texture(plaqueCanvas(name, false))), 0, 0.58, 0.531, figure);
		plate.scale.set(0.98, 0.98 * 0.28, 1);
		walls.push({ x, z, width: 1.3, depth: 1.3 });
	};

	const column = (x: number, z: number) => {
		box(shadowStone, x, 0.1, z, 0.78, 0.2, 0.78);
		box(marble, x, 0.24, z, 0.66, 0.16, 0.66);
		mesh(fluted, marble, x, 2.45, z);
		box(marble, x, 4.65, z, 0.67, 0.2, 0.67);
		box(ivory, x, 4.81, z, 0.8, 0.15, 0.8);
		walls.push({ x, z, width: 0.78, depth: 0.78 });
	};
	const boardTexture = document.createElement('canvas');
	boardTexture.width = boardTexture.height = 128;
	const boardContext = boardTexture.getContext('2d')!;
	for (let rank = 0; rank < 8; rank++) {
		for (let file = 0; file < 8; file++) {
			boardContext.fillStyle = (rank + file) % 2 ? '#e7cca2' : '#634630';
			boardContext.fillRect(file * 16, rank * 16, 16, 16);
		}
	}
	const squares = material(0xffffff, texture(boardTexture));
	const plaque = (title: string, passed: boolean, x: number, y: number, z: number, yaw: number, width = 2.58) =>
		panel(material(0xffffff, texture(plaqueCanvas(title, passed))), x, y, z, width, width * 0.28, yaw);

	scene.add(new THREE.HemisphereLight(0xffead1, 0x917258, 1.75));
	const warmLight = new THREE.DirectionalLight(0xffddaa, 1.8);
	warmLight.position.set(-4, 8, 6);
	scene.add(warmLight);
	const fill = new THREE.DirectionalLight(0xd5ddec, 0.95);
	fill.position.set(5, 2, -7);
	scene.add(fill);

	const slab = mesh(plane, floor, 0, 0, middle);
	slab.rotation.x = -Math.PI / 2;
	slab.scale.set(hallWidth, length, 1);
	box(blue, 0, HEIGHT + 0.065, middle, hallWidth, 0.13, length);
	box(red, 0, -0.012, middle, 2.38, 0.03, length - 1.15);
	for (const side of [-1, 1]) {
		box(gold, side * 1.12, 0.003, middle, 0.045, 0.012, length - 1.2);
		box(shadowStone, side * (HALL - 0.21), 4.98, middle, 0.4, 0.26, length);
	}
	for (let z = FRONT - 0.45; z > back; z -= BAY / 2) {
		box(marble, 0, HEIGHT - 0.11, z, hallWidth, 0.24, 0.25);
		for (const x of [-2.46, 0, 2.46]) {
			box(shadowStone, x, HEIGHT - 0.08, z - BAY / 4, 0.13, 0.19, BAY / 2);
			box(gold, x, HEIGHT - 0.19, z, 0.22, 0.1, 0.32);
		}
	}
	wall(0, FRONT, hallWidth + 0.3, 0.3);
	wall(0, back, hallWidth + 0.3, 0.3);
	plaque(options.heading, false, 0, 3.28, back + 0.17, 0, 5.3);

	for (const side of [-1, 1]) {
		wall(side * HALL, FRONT / 2, 0.28, FRONT);
		column(side * (HALL - 0.52), 2.3);
	}
	for (let row = 0; row < rows; row++) {
		const z = -(row + 0.5) * BAY;
		for (const side of [-1, 1]) {
			const lesson = options.lessons[row * 2 + Number(side === 1)];
			const x = side * HALL;
			const yaw = -side * Math.PI / 2;
			if (!lesson) {
				wall(x, z, 0.3, BAY);
				continue;
			}
			const jamb = (BAY - DOOR) / 2;
			for (const offset of [-1, 1]) {
				wall(x, z + offset * (DOOR / 2 + jamb / 2), 0.3, jamb);
				box(marble, x - side * 0.12, 1.53, z + offset * (DOOR / 2 + 0.09), 0.39, 3.06, 0.18);
			}
			box(limestone, x, 4.29, z, 0.3, 2.62, DOOR);
			box(marble, x - side * 0.16, 3.07, z, 0.47, 0.22, 2.94);
			mesh(gable, marble, x - side * 0.2, 3.92, z).rotation.y = yaw;
			plaque(lesson.title, lesson.passed, x - side * 0.205, 3.55, z, yaw);
			panel(friezeMaterial, x - side * 0.163, 4.57, z, BAY, 0.36, yaw);
			column(x - side * 0.54, z + BAY / 2 - 0.45);
			const torchX = x - side * 0.38;
			mesh(bowl, gold, torchX, 2.17, z - 1.85);
			mesh(ember, flame, torchX, 2.38, z - 1.85);

			const centerX = x + side * DEPTH / 2;
			const outerX = x + side * DEPTH;
			const chamber = mesh(plane, roomFloor, centerX, 0, z);
			chamber.rotation.x = -Math.PI / 2;
			chamber.scale.set(DEPTH, BAY, 1);
			box(blue, centerX, HEIGHT + 0.065, z, DEPTH, 0.13, BAY);
			wall(outerX, z, 0.3, BAY);
			wall(centerX, z + BAY / 2, DEPTH + 0.3, 0.3);
			if (!options.lessons[(row + 1) * 2 + Number(side === 1)]) {
				wall(centerX, z - BAY / 2, DEPTH + 0.3, 0.3);
			}
			let accent = roomAccents.get(lesson.accent);
			if (!accent) {
				accent = material(lesson.accent);
				roomAccents.set(lesson.accent, accent);
			}
			box(accent, outerX - side * 0.19, 2.72, z, 0.1, 2.45, 3.85);
			panel(friezeMaterial, outerX - side * 0.25, 3.78, z, 3.85, 0.32, yaw);
			plaque(lesson.title, lesson.passed, outerX - side * 0.251, 2.78, z, yaw, 3.5);
			// the board table stands in the middle of the room
			const tableX = centerX;
			box(shadowStone, tableX, 0.1, z, 1.34, 0.2, 1.34);
			box(marble, tableX, 0.54, z, 0.86, 0.94, 0.86);
			box(dark, tableX, 1.025, z, 1.21, 0.1, 1.21);
			walls.push({ x: tableX, z, width: 1.34, depth: 1.34 });
			const board = mesh(plane, squares, tableX, 1.077, z);
			board.rotation.x = -Math.PI / 2;
			board.scale.set(1.12, 1.12, 1);
			for (const offset of [-(BAY / 2 - 0.9), BAY / 2 - 0.9]) {
				const urnX = outerX - side * 0.53;
				box(marble, urnX, 0.24, z + offset, 0.68, 0.48, 0.68);
				mesh(urn, red, urnX, 0.48, z + offset);
				walls.push({ x: urnX, z: z + offset, width: 0.68, depth: 0.68 });
			}
			// the master of this lesson, beside the table, turned to face the door
			if (lesson.master) statue(lesson.master, centerX + side * 1.9, z - 2.1, -side * Math.PI / 2);
		}
	}

	return {
		blocked(x: number, z: number) {
			return walls.some((wall) => Math.abs(x - wall.x) < wall.width / 2 + RADIUS && Math.abs(z - wall.z) < wall.depth / 2 + RADIUS);
		},
		roomAt(x: number, z: number) {
			if (Math.abs(x) <= HALL + 0.15 || z >= 0 || z <= back) return null;
			return options.lessons[Math.floor(-z / BAY) * 2 + Number(x > 0)]?.slug ?? null;
		},
		dispose() {
			resources.forEach((resource) => resource.dispose());
		},
	};
}

function plaqueCanvas(title: string, passed: boolean): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = 768;
	canvas.height = 216;
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#ecdbba';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.strokeStyle = passed ? '#a67325' : '#92714f';
	context.lineWidth = 7;
	context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
	context.fillStyle = '#392719';
	context.font = 'bold 52px Georgia, serif';
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	const lines = wrap(context, title, 635);
	lines.forEach((line, index) => context.fillText(line, 384, 108 + (index - (lines.length - 1) / 2) * 55, 635));
	if (passed) {
		context.fillStyle = '#976820';
		context.font = 'bold 40px Georgia, serif';
		context.fillText('✓', 716, 39);
	}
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
