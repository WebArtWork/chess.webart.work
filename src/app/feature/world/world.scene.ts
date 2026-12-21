import type * as Three from 'three';
import { loadModels, modelCopy, WorldModels } from './world.models';

type ThreeModule = typeof Three;

export interface TempleLesson {
	slug: string;
	title: string;
	passed: boolean;
	accent: number;
}

export type WalkMode = 'paused' | 'locked' | 'drag' | 'game';

/** A puzzle position on a table, set by the page. */
export interface TablePosition {
	fen: string;
	/** The side the visitor plays, at the bottom of the board. */
	color: 'w' | 'b';
	lastMove: { from: string; to: string } | null;
	/** Whether the visitor may move now. */
	interactive: boolean;
	/** After a missed puzzle: the move that was needed, shown on the board. */
	hint?: { from: string; to: string } | null;
	/** A hint: the square of the piece that has to move. */
	clue?: string | null;
}

/** A game at a room's table, as the page shows it. */
export interface TableGameState {
	slug: string;
	/** The visitor's colour. */
	color: 'w' | 'b';
	/** Whose move it is, or 'over'. */
	turn: 'you' | 'keeper' | 'over';
	check: boolean;
	result: 'win' | 'loss' | 'draw' | null;
	reason: 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty' | 'resigned' | 'agreed' | null;
	/** The visitor's draw offer: waiting for the keeper's answer, or just declined. */
	draw: 'none' | 'pending' | 'declined';
	/** Whether a draw can be offered now: on your move, and not again right after a refusal. */
	canOfferDraw: boolean;
}

/** One part of a lesson on the parchment: a heading, then paragraphs or list points. */
export interface ScrollBlock {
	heading?: string;
	/** `marker` is a bullet or a number, hung to the left of the text. */
	items: { text: string; marker?: string }[];
}

/** A whole lesson, written on the parchment on the room's wall page by page while its keeper talks. */
export interface ScrollText {
	speaker: string;
	title: string;
	blocks: ScrollBlock[];
}

export interface WorldScene {
	enter(): void;
	/** Shows a lesson's text on its room's wall parchment, or puts the title back (null). */
	write(slug: string, text: ScrollText | null): void;
	/** How long each page of a lesson stays on the parchment. */
	setPageSeconds(seconds: number): void;
	/** The size of the text on the parchment, in canvas pixels. */
	setFontSize(size: number): void;
	/** Lights a room's candles over its door: one for the lesson read, a blue one for its puzzles done. */
	setRoomProgress(slug: string, read: boolean, solved: boolean): void;
	/** The page's panels over the view, in pixels: the board at a table is framed between them. */
	setInsets(top: number, bottom: number): void;
	/** Leaves the game at the table: the keeper goes back and the visitor stands up. */
	leaveGame(): void;
	/** Offers the keeper a draw; they accept or decline by the position. */
	offerDraw(): void;
	/** Sits down at a room's table for a game with its keeper. */
	startGame(slug: string): void;
	/** Sits down at a room's table to solve puzzles; the page then shows them with showPosition. */
	startPuzzles(slug: string): void;
	/** Puts a puzzle position on the table: whose side the visitor plays and whether they may move. */
	showPosition(position: TablePosition): void;
	/** Walking with a touch joystick: x to the right, y forward, each from -1 to 1. */
	setMove(x: number, y: number): void;
	/** The talk key (E) for touch and VR: talks to the keeper in front of you, or ends the talk. */
	interact(): void;
	/** The sit key (C) for touch: sits down at the table you stand at. */
	sit(): void;
	/** Turns the parchment page of the lesson being told. */
	turnPage(direction: 1 | -1): void;
	/** Stops walking (touch). */
	pause(): void;
	/** Whether this browser can show the temple in a VR headset (WebXR). */
	vrSupported(): Promise<boolean>;
	/** Starts the immersive VR session, as in Meta Quest. */
	enterVR(): Promise<void>;
	/** The lines of the panel that floats in front of the eyes in VR, where the page's own panels are not seen. */
	setVrText(lines: string[]): void;
	dispose(): void;
}

interface WorldOptions {
	lessons: TempleLesson[];
	/** How long each page of a lesson stays on the parchment before the next one. */
	pageSeconds: number;
	/** The size of the text on the parchment, in canvas pixels. */
	fontSize: number;
	heading: string;
	onMode(mode: WalkMode): void;
	onRoom(slug: string | null): void;
	/** The visitor stepped up to a room's keeper, or away (null). */
	onNear(slug: string | null): void;
	/** E started a talk with a keeper, or ended it (null). */
	onTalk(slug: string | null): void;
	/** A lesson's parchment reached its last page: the lesson has been read. */
	onRead(slug: string): void;
	/** The visitor stands at a room's chess table, or left it (null). */
	onTable(slug: string | null): void;
	/** C at a table: the page asks whether to play a game or solve puzzles. */
	onSit(slug: string): void;
	/** VR: a headset session started or ended. */
	onVR(active: boolean): void;
	/** VR: the controller chose what to do at a table, with no dialog to click. */
	onVrSit(slug: string, kind: 'game' | 'puzzles'): void;
	/** VR: a button for the puzzle or the game at the table: hint, next puzzle, or offer a draw. */
	onVrAction(action: 'primary' | 'secondary'): void;
	/** A move the visitor made in a puzzle; the page checks it and shows the next position. */
	onPuzzleMove(from: string, to: string, promotion?: string): void;
	/** A game at a table started, changed or ended (null). */
	onGame(state: TableGameState | null): void;
	/** The keeper's reply in a game: a move in UCI, e.g. "e7e5". */
	chooseMove(slug: string, fen: string, history: string[]): Promise<string | null>;
	/** Whether the keeper agrees to a draw in this position. */
	judgeDraw(slug: string, fen: string, history: string[]): Promise<boolean>;
}

const HALL = 3.75;
/** How far each lesson room reaches out from the hall. */
const DEPTH = 9;
/** The width of each lesson room along the hall, which is also the step from door to door. */
const BAY = 8;
const HEIGHT = 5.6;
const DOOR = 2.35;
const FRONT = 7;
/** The temple's way out: a double door in the middle of the front wall. */
const DOORWAY = 2.4;
const DOOR_HEIGHT = 3.7;
const EYE = 1.68;
const RADIUS = 0.25;
// a little faster, since the hall got longer with the bigger rooms
const SPEED = 5.5;
const MOVEMENT = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
/** How close the visitor has to stand to talk to a keeper. */
const TALK_DISTANCE = 2.8;
/** How close the visitor has to stand to a table to sit down for a game. */
const TABLE_DISTANCE = 2.1;
/** The board on each table: its size and the height of its surface. */
const BOARD_SIZE = 1.12;
const BOARD_Y = 1.077;
const SQUARE = BOARD_SIZE / 8;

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

	// models from the GLBs that exist; the rest of the objects are drawn from code until theirs arrive
	const models = await loadModels(THREE);
	const temple = buildTemple(THREE, scene, options, models);
	// the sky over the street: it goes with the visitor, behind everything else. Indoors the thick fog
	// hides it (the far end of the hall must not open onto the sky); the fog thins towards the door
	const skyCanvas = document.createElement('canvas');
	skyCanvas.width = 2;
	skyCanvas.height = 256;
	const skyContext = skyCanvas.getContext('2d')!;
	const skyGradient = skyContext.createLinearGradient(0, 0, 0, 256);
	skyGradient.addColorStop(0, '#4f86c2');
	skyGradient.addColorStop(0.45, '#9cc3e2');
	skyGradient.addColorStop(0.5, '#dce7e6');
	skyGradient.addColorStop(1, '#b9c9a4');
	skyContext.fillStyle = skyGradient;
	skyContext.fillRect(0, 0, 2, 256);
	const skyMap = new THREE.CanvasTexture(skyCanvas);
	skyMap.colorSpace = THREE.SRGBColorSpace;
	const sky = new THREE.Mesh(
		new THREE.SphereGeometry(58, 32, 16),
		new THREE.MeshBasicMaterial({ map: skyMap, side: THREE.BackSide, depthWrite: false }),
	);
	sky.renderOrder = -1;
	scene.add(sky);
	const fog = scene.fog as Three.FogExp2;
	const indoorFog = new THREE.Color(0x30241e);
	const outdoorFog = new THREE.Color(0xc9dae0);
	let outdoors = -1;
	const held = new Set<string>();
	const events = new AbortController();
	const listener = { signal: events.signal };
	let mode: WalkMode = 'paused';
	let dragging = false;
	/** The finger that turns the view, and where it was. */
	let look: { id: number; x: number; y: number } | null = null;
	/** On a phone there is no pointer lock: looking is by dragging, walking by the joystick. */
	let touch = false;
	const joystick = { x: 0, y: 0 };
	let room: string | null = null;
	let near: string | null = null;
	let talking: string | null = null;
	let table: string | null = null;
	const talk = (slug: string | null) => {
		if (talking === slug) return;
		talking = slug;
		options.onTalk(slug);
	};

	const setMode = (next: WalkMode) => {
		if (mode === next) return;
		held.clear();
		dragging = false;
		look = null;
		joystick.x = joystick.y = 0;
		mode = next;
		options.onMode(mode);
	};
	const enter = () => {
		canvas.focus({ preventScroll: true });
		touch = window.matchMedia('(pointer: coarse)').matches;
		if (touch || !canvas.requestPointerLock) {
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
	const interact = () => {
		if (mode === 'paused' || mode === 'game' || !near) return;
		talk(talking === near ? null : near);
	};
	const sit = () => {
		if (mode === 'paused' || mode === 'game' || !table) return;
		setMode('paused');
		if (document.pointerLockElement === canvas) document.exitPointerLock();
		options.onSit(table);
	};
	window.addEventListener('keydown', (event) => {
		if (mode === 'paused' || event.altKey || event.ctrlKey || event.metaKey) return;
		if (mode === 'game') {
			if (event.code === 'Escape') leaveGame();
			return;
		}
		// C sits down at the table for a game with the keeper
		if (event.code === 'KeyC' && table && !event.repeat) {
			event.preventDefault();
			sit();
			return;
		}
		if (MOVEMENT.includes(event.code)) {
			held.add(event.code);
			event.preventDefault();
		}
		if (event.code === 'Escape' && mode === 'drag') setMode('paused');
		// E talks to the keeper in front of you; E again ends the talk
		if (event.code === 'KeyE' && near && !event.repeat) {
			event.preventDefault();
			interact();
		}
	}, listener);
	window.addEventListener('keyup', (event) => held.delete(event.code), listener);
	window.addEventListener('blur', () => held.clear(), listener);
	canvas.addEventListener('blur', () => {
		if (mode === 'drag' && !touch && !xrActive) setMode('paused');
	}, listener);
	canvas.addEventListener('pointerdown', (event) => {
		if (mode === 'game' && event.button === 0) {
			pickSquare(() => aimAtPointer(event));
			return;
		}
		if (mode !== 'drag' || event.button !== 0) return;
		dragging = true;
		if (event.pointerType === 'touch') look = { id: event.pointerId, x: event.clientX, y: event.clientY };
		canvas.setPointerCapture(event.pointerId);
	}, listener);
	// a finger has no mouse movement: its drag turns the view by how far it moved
	canvas.addEventListener('pointermove', (event) => {
		if (!look || look.id !== event.pointerId || mode !== 'drag') return;
		turn((event.clientX - look.x) * 0.005, (event.clientY - look.y) * 0.005);
		look.x = event.clientX;
		look.y = event.clientY;
	}, listener);
	// the mouse wheel turns the pages of the parchment in the room you stand in
	let wheel = 0;
	canvas.addEventListener('wheel', (event) => {
		if (!talking || room !== talking || mode === 'game') return;
		event.preventDefault();
		// a notch of the wheel is about 100; a touchpad sends many small steps, gathered into one turn
		wheel += event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
		if (Math.abs(wheel) < 90) return;
		temple.turnPage(talking, Math.sign(wheel));
		wheel = 0;
	}, { signal: events.signal, passive: false });
	canvas.addEventListener('lostpointercapture', () => {
		dragging = false;
		look = null;
	}, listener);
	/** Turns the view; in VR the head turns it, so only the pitch-free yaw of the rig is ever touched. */
	const turn = (yaw: number, pitch: number) => {
		if (xrActive) return;
		needsRender = true;
		camera.rotation.y -= yaw;
		camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - pitch, -1.45, 1.45);
	};
	document.addEventListener('mousemove', (event) => {
		if (mode !== 'locked' && !dragging) return;
		turn(event.movementX * 0.0024, event.movementY * 0.0024);
	}, listener);

	let needsRender = true;
	/** Set once the table code exists: frames the board again after a resize. */
	let reframe: (() => void) | null = null;
	const resize = () => {
		const { clientWidth: width, clientHeight: height } = host;
		if (!width || !height || renderer.xr.isPresenting) return;
		renderer.setSize(width, height);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		reframe?.();
		needsRender = true;
	};
	const observer = new ResizeObserver(resize);
	observer.observe(host);
	resize();

	// ---------- a game at a room's table
	let tween: {
		fromPosition: Three.Vector3;
		toPosition: Three.Vector3;
		fromRotation: Three.Quaternion;
		toRotation: Three.Quaternion;
		t: number;
		seconds: number;
		done?: () => void;
	} | null = null;
	const moveCamera = (position: Three.Vector3, rotation: Three.Quaternion, seconds: number, done?: () => void) => {
		if (xrActive) {
			// in a headset the head is the camera: the rig carries the visitor to the seat at once
			placeRig(position, new THREE.Euler().setFromQuaternion(rotation, 'YXZ').y);
			done?.();
			return;
		}
		tween = { fromPosition: camera.position.clone(), toPosition: position, fromRotation: camera.quaternion.clone(), toRotation: rotation, t: 0, seconds, done };
	};
	const pieces = pieceFactory(THREE, models);
	const raycaster = new THREE.Raycaster();
	const pointer = new THREE.Vector2();
	let game: {
		slug: string;
		chess: import('chess.js').Chess;
		color: 'w' | 'b';
		spot: TableSpot;
		group: Three.Group;
		marks: Three.Group;
		selected: string | null;
		lastMove: [string, string] | null;
		/** Puzzles: the move that was needed, after a miss. */
		hint: [string, string] | null;
		/** Puzzles: the square of the piece to move, when a hint shows it. */
		clue: string | null;
		over: TableGameState['reason'] | 'done' | null;
		draw: TableGameState['draw'];
		/** The number of half-moves when the keeper last declined a draw. */
		declinedAt: number | null;
		standing: { position: Three.Vector3; rotation: Three.Euler };
		/** Bumped when the game ends, so a late engine reply is dropped. */
		round: number;
		/** A game with the keeper, or puzzles that the page drives. */
		kind: 'game' | 'puzzle';
		/** Puzzles: whether the visitor may move now. */
		interactive: boolean;
	} | null = null;
	let rounds = 0;

	/** The centre of a square on the table, seen from the visitor's chair. */
	const squareAt = (square: string, entry: NonNullable<typeof game>) => {
		const file = square.charCodeAt(0) - 97;
		const rank = Number(square[1]) - 1;
		// from the visitor's seat: their own pieces near them, the a-file on White's left
		const column = entry.color === 'w' ? file : 7 - file;
		const row = entry.color === 'w' ? rank : 7 - rank;
		const { x, z, side } = entry.spot;
		// forward (towards the keeper) is +side along x; right is +side along z
		return new THREE.Vector3(x + side * (row - 3.5) * SQUARE, BOARD_Y, z + side * (column - 3.5) * SQUARE);
	};
	const squareFrom = (point: Three.Vector3, entry: NonNullable<typeof game>) => {
		const { x, z, side } = entry.spot;
		const row = Math.floor(((point.x - x) * side) / SQUARE + 4);
		const column = Math.floor(((point.z - z) * side) / SQUARE + 4);
		if (row < 0 || row > 7 || column < 0 || column > 7) return null;
		const file = entry.color === 'w' ? column : 7 - column;
		const rank = entry.color === 'w' ? row : 7 - row;
		return `${String.fromCharCode(97 + file)}${rank + 1}`;
	};

	/** Puts the pieces and the marks (last move, selection, legal moves) on the table. */
	const drawBoard = () => {
		if (!game) return;
		const entry = game;
		entry.group.clear();
		entry.marks.clear();
		entry.chess.board().forEach((rank) =>
			rank.forEach((piece) => {
				if (!piece) return;
				const model = pieces.make(piece.type, piece.color);
				model.position.copy(squareAt(piece.square, entry));
				// knights look across the board, towards the other side (their nose is local +x)
				const towardsKeeper = entry.spot.side > 0 ? 0 : Math.PI;
				model.rotation.y = piece.color === entry.color ? towardsKeeper : towardsKeeper + Math.PI;
				// knights turn a quarter, so their horse's profile faces the visitor instead of its edge
				if (piece.type === 'n') model.rotation.y += Math.PI / 2;
				entry.group.add(model);
			}),
		);
		const mark = (square: string, kind: MarkKind) => {
			const spot = pieces.mark(kind);
			spot.position.copy(squareAt(square, entry));
			spot.position.y += 0.002;
			entry.marks.add(spot);
		};
		entry.lastMove?.forEach((square) => mark(square, 'last'));
		entry.hint?.forEach((square) => mark(square, 'hint'));
		if (entry.clue && entry.clue !== entry.selected) mark(entry.clue, 'clue');
		// coordinates, as on a printed board: files along the visitor's nearest rank, ranks down their left file
		const { side } = entry.spot;
		for (let index = 0; index < 8; index++) {
			const file = String.fromCharCode(97 + (entry.color === 'w' ? index : 7 - index));
			const rank = String(entry.color === 'w' ? index + 1 : 8 - index);
			const near = file + (entry.color === 'w' ? '1' : '8');
			const left = (entry.color === 'w' ? 'a' : 'h') + rank;
			const corner = SQUARE * 0.33;
			// the letter in the bottom right corner of its square, the number in the top left
			const letter = pieces.label(file, isDark(near));
			letter.position.copy(squareAt(near, entry)).add(new THREE.Vector3(-side * corner, 0.003, side * corner));
			// flat on the board, its top towards the keeper, so it reads the right way up from the chair
			letter.rotation.order = 'YXZ';
			letter.rotation.set(-Math.PI / 2, -side * Math.PI / 2, 0);
			entry.marks.add(letter);
			const number = pieces.label(rank, isDark(left));
			number.position.copy(squareAt(left, entry)).add(new THREE.Vector3(side * corner, 0.003, -side * corner));
			number.rotation.order = 'YXZ';
			number.rotation.set(-Math.PI / 2, -side * Math.PI / 2, 0);
			entry.marks.add(number);
		}
		if (entry.selected) {
			mark(entry.selected, 'selected');
			// an empty square gets a dot; a piece that can be taken gets a ring around it, as on chess.com
			for (const move of entry.chess.moves({ square: entry.selected as import('chess.js').Square, verbose: true }))
				mark(move.to, entry.chess.get(move.to) ? 'capture' : 'target');
		}
	};

	// a draw can be offered on your own move, once per two moves of yours after a refusal
	const canOfferDraw = (entry: NonNullable<typeof game>) =>
		!entry.over &&
		entry.draw !== 'pending' &&
		entry.chess.turn() === entry.color &&
		entry.chess.history().length >= 2 &&
		(entry.declinedAt === null || entry.chess.history().length >= entry.declinedAt + 4);

	const offerDraw = async () => {
		if (!game || tween || !canOfferDraw(game) || game.chess.isGameOver()) return;
		const entry = game;
		const round = entry.round;
		entry.draw = 'pending';
		entry.selected = null;
		drawBoard();
		report();
		const started = performance.now();
		const history = entry.chess.history();
		const accepted = await options.judgeDraw(entry.slug, entry.chess.fen(), history).catch(() => false);
		// the keeper takes a moment to look at the board before answering
		const wait = 1200 - (performance.now() - started);
		if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
		if (game !== entry || entry.round !== round || entry.over) return;
		if (accepted) entry.over = 'agreed';
		else entry.declinedAt = history.length;
		entry.draw = accepted ? 'none' : 'declined';
		report();
	};

	const report = () => {
		if (!game) return options.onGame(null);
		if (game.kind === 'puzzle') return;
		const { chess, color, over } = game;
		let result: TableGameState['result'] = null;
		let reason: TableGameState['reason'] = null;
		if (over === 'resigned') {
			result = 'loss';
			reason = 'resigned';
		} else if (over === 'agreed') {
			result = 'draw';
			reason = 'agreed';
		} else if (chess.isGameOver()) {
			reason = chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate' : chess.isThreefoldRepetition() ? 'repetition' : chess.isInsufficientMaterial() ? 'insufficient' : 'fifty';
			result = chess.isCheckmate() ? (chess.turn() === color ? 'loss' : 'win') : 'draw';
		}
		options.onGame({
			slug: game.slug,
			color,
			turn: result ? 'over' : chess.turn() === color ? 'you' : 'keeper',
			check: chess.inCheck(),
			result,
			reason,
			draw: game.draw,
			canOfferDraw: !result && canOfferDraw(game),
		});
	};

	const play = (from: string, to: string, promotion?: string) => {
		if (!game) return false;
		try {
			// a pawn reaching the last rank becomes a queen unless the keeper chose otherwise
			const move = game.chess.move({ from, to, promotion: promotion ?? 'q' });
			game.lastMove = [move.from, move.to];
			game.selected = null;
			// a refused offer is forgotten once the game goes on
			if (game.draw === 'declined') game.draw = 'none';
			drawBoard();
			report();
			return true;
		} catch {
			return false;
		}
	};

	const keeperMoves = async () => {
		if (!game || game.chess.isGameOver() || game.chess.turn() === game.color) return;
		const entry = game;
		const round = entry.round;
		const started = performance.now();
		const history = entry.chess.history();
		const uci = await options.chooseMove(entry.slug, entry.chess.fen(), history).catch(() => null);
		// a keeper thinks at least a moment, like a person at the board
		const wait = 700 - (performance.now() - started);
		if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
		if (game !== entry || entry.round !== round || entry.over) return;
		const fallback = entry.chess.moves({ verbose: true });
		const move = uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] } : fallback[Math.floor(Math.random() * fallback.length)];
		if (move && !play(move.from, move.to, move.promotion)) {
			const any = fallback[0];
			if (any) play(any.from, any.to, any.promotion);
		}
	};

	/** Aims the ray at the point of the canvas a pointer touches. */
	const aimAtPointer = (event: PointerEvent) => {
		const rect = canvas.getBoundingClientRect();
		pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
		raycaster.setFromCamera(pointer, camera);
	};
	const pickSquare = (aim: () => void) => {
		if (!game || tween || game.over || game.draw === 'pending' || game.chess.isGameOver() || game.chess.turn() !== game.color) return;
		if (game.kind === 'puzzle' && !game.interactive) return;
		aim();
		const hit = raycaster.intersectObject(game.spot.board, false)[0];
		const square = hit ? squareFrom(hit.point, game) : null;
		if (!square) return;
		const piece = game.chess.get(square as import('chess.js').Square);
		if (game.selected && game.selected !== square && !(piece && piece.color === game.color)) {
			if (game.kind === 'puzzle') {
				const legal = game.chess.moves({ square: game.selected as import('chess.js').Square, verbose: true }).find((move) => move.to === square);
				const from = game.selected;
				game.selected = null;
				drawBoard();
				if (legal) {
					// the page checks the move and puts the next position on the table
					game.interactive = false;
					options.onPuzzleMove(from, square, legal.promotion ? 'q' : undefined);
				}
				return;
			}
			if (play(game.selected, square)) void keeperMoves();
			else {
				game.selected = null;
				drawBoard();
			}
			return;
		}
		game.selected = piece && piece.color === game.color && game.selected !== square ? square : null;
		drawBoard();
	};

	const startGame = async (slug: string, kind: 'game' | 'puzzle' = 'game') => {
		const spot = temple.table(slug);
		if (!spot || game) return;
		const { Chess } = await import('chess.js');
		talk(null);
		const standing = xrActive ? { position: headWorld().clone(), rotation: new THREE.Euler(0, headYaw(), 0, 'YXZ') } : { position: camera.position.clone(), rotation: camera.rotation.clone() };
		setMode('game');
		if (document.pointerLockElement === canvas) document.exitPointerLock();
		const group = new THREE.Group();
		const marks = new THREE.Group();
		scene.add(group, marks);
		game = { slug, chess: new Chess(), color: Math.random() < 0.5 ? 'w' : 'b', spot, group, marks, selected: null, lastMove: null, hint: null, clue: null, over: null, draw: 'none', declinedAt: null, standing, round: ++rounds, kind, interactive: false };
		// puzzles start on an empty board until the page sends the first position
		if (kind === 'puzzle') game.chess.clear();
		// the keeper walks round to the far side of the table
		temple.sendKeeper(slug, spot.x + spot.side * 0.95, spot.z);
		// the visitor sits on the near side and looks down at the board, framed between the page's panels
		if (!xrActive) {
			framed = spot;
			applyView();
		}
		const seat = seatView(spot);
		drawBoard();
		report();
		settled = false;
		moveCamera(seat.position, seat.rotation, 1.3, () => {
			// the card fills in while the visitor sits down (the first puzzle loads): it then holds still
			if (settleTimer) clearTimeout(settleTimer);
			settleTimer = setTimeout(() => (settled = true), 800);
			if (kind === 'game') void keeperMoves();
		});
	};

	// ---------- framing the board between the page's panels (the header above, the card below)
	let insets = { top: 0, bottom: 0 };
	let framed: TableSpot | null = null;
	/** Seated and the card has settled: the framing no longer follows the card. */
	let settled = false;
	let settleTimer: ReturnType<typeof setTimeout> | null = null;
	/** The free part of the view, between the panels, never less than a third of it. */
	const freeInsets = (height: number) => {
		const room = Math.max(0, height * 0.66 - 1);
		const top = Math.min(insets.top, room / 2);
		return { top, bottom: Math.min(insets.bottom, room - top) };
	};
	/**
	 * While seated, the view is the lower part of a taller one: its centre lands in the middle of the
	 * free space, and the board, sized to that space, is not covered by the header or the card.
	 */
	const applyView = () => {
		const { clientWidth: width, clientHeight: height } = host;
		if (!width || !height || xrActive) return;
		if (framed) {
			const { top, bottom } = freeInsets(height);
			const full = height + top + bottom;
			camera.aspect = width / full;
			camera.setViewOffset(width, full, 0, bottom, width, height);
		} else {
			camera.clearViewOffset();
			camera.aspect = width / height;
		}
		camera.updateProjectionMatrix();
	};
	/** Where to sit: at an angle, so the pieces show their profiles, and far enough to see the whole board. */
	const seatView = (spot: TableSpot) => {
		const { clientWidth: width, clientHeight: height } = host;
		const { top, bottom } = freeInsets(height || 1);
		const full = (height || 1) + top + bottom;
		const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
		// the board with its frame and the tall pieces, as a ball to fit in the free space
		const reach = 0.8;
		const free = ((height || 1) - top - bottom) / full;
		const distance = Math.max(1.3, reach / (tan * free), reach / (tan * ((width || 1) / full)));
		const target = new THREE.Vector3(spot.x, BOARD_Y + 0.06, spot.z);
		const position = target.clone().addScaledVector(new THREE.Vector3(-spot.side * 0.62, 0.785, 0).normalize(), distance);
		// a camera, not a plain object: lookAt points a camera's -z at the target, as the view needs
		const look = new THREE.PerspectiveCamera();
		look.position.copy(position);
		look.lookAt(target);
		return { position, rotation: look.quaternion.clone() };
	};
	reframe = () => {
		applyView();
		// seated and still: move to the new seat at once; a sit-down in progress ends where it is told
		// (leaveGame sets round to -1: standing up is not turned back into sitting down)
		if (!framed || !game || game.round === -1) return;
		const seat = seatView(framed);
		if (tween) {
			tween.toPosition = seat.position;
			tween.toRotation = seat.rotation;
		} else {
			camera.position.copy(seat.position);
			camera.quaternion.copy(seat.rotation);
		}
	};

	const showPosition = async (position: TablePosition) => {
		if (!game || game.kind !== 'puzzle') return;
		const { Chess } = await import('chess.js');
		if (!game || game.kind !== 'puzzle') return;
		game.chess = new Chess(position.fen);
		game.color = position.color;
		game.lastMove = position.lastMove ? [position.lastMove.from, position.lastMove.to] : null;
		game.hint = position.hint ? [position.hint.from, position.hint.to] : null;
		game.clue = position.clue ?? null;
		game.interactive = position.interactive;
		game.selected = null;
		drawBoard();
	};

	const leaveGame = () => {
		if (!game) return;
		const entry = game;
		// leaving an unfinished game gives it up
		if (entry.kind === 'game' && !entry.chess.isGameOver() && entry.chess.history().length && !entry.over) {
			entry.over = 'resigned';
			report();
		}
		entry.over ??= 'done';
		entry.round = -1;
		temple.sendKeeper(entry.slug, null);
		const rotation = new THREE.Quaternion().setFromEuler(entry.standing.rotation);
		moveCamera(entry.standing.position, rotation, 0.9, () => {
			scene.remove(entry.group, entry.marks);
			if (!xrActive) camera.rotation.copy(entry.standing.rotation);
			framed = null;
			settled = false;
			if (settleTimer) clearTimeout(settleTimer);
			applyView();
			game = null;
			options.onGame(null);
			setMode(xrActive ? 'drag' : 'paused');
		});
	};

	// ---------- VR: the camera rides on a rig, and the headset moves the camera inside it
	const rig = new THREE.Group();
	let xrActive = false;
	const headPosition = new THREE.Vector3();
	const headDirection = new THREE.Vector3();
	const headWorld = () => headPosition.copy(camera.position).applyQuaternion(rig.quaternion).add(rig.position);
	const headYaw = () => {
		headDirection.set(0, 0, -1).applyQuaternion(camera.quaternion).applyQuaternion(rig.quaternion);
		return Math.atan2(-headDirection.x, -headDirection.z);
	};
	/** Puts the rig so the head stands at a point on the floor, looking along a yaw. */
	const placeRig = (position: Three.Vector3, yaw: number) => {
		const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
		rig.rotation.y = yaw - Math.atan2(-forward.x, -forward.z);
		const offset = new THREE.Vector3(camera.position.x, 0, camera.position.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), rig.rotation.y);
		rig.position.set(position.x - offset.x, rig.position.y, position.z - offset.z);
	};
	/** Turns the rig about the head, so a snap turn does not swing the visitor sideways. */
	const turnRig = (angle: number) => {
		const before = headWorld().clone();
		rig.rotation.y += angle;
		const after = headWorld();
		rig.position.x += before.x - after.x;
		rig.position.z += before.z - after.z;
	};
	/** Where the visitor stands, which is the head in VR. */
	const standingAt = () => (xrActive ? headWorld() : camera.position);

	// the controllers: a ray each, which picks squares on the board
	const controllers = [0, 1].map((index) => {
		const controller = renderer.xr.getController(index);
		const line = new THREE.Line(
			new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -2.5)]),
			new THREE.LineBasicMaterial({ color: 0xf3d5a0 }),
		);
		controller.add(line);
		controller.addEventListener('selectstart', () => {
			if (!xrActive || mode !== 'game') return;
			pickSquare(() => {
				const matrix = new THREE.Matrix4().extractRotation(controller.matrixWorld);
				raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
				raycaster.ray.direction.set(0, 0, -1).applyMatrix4(matrix);
			});
		});
		rig.add(controller);
		return { controller, line };
	});

	// the panel in front of the eyes: the page's panels are not seen in a headset
	const hudCanvas = document.createElement('canvas');
	hudCanvas.width = 1024;
	hudCanvas.height = 384;
	const hudTexture = new THREE.CanvasTexture(hudCanvas);
	hudTexture.colorSpace = THREE.SRGBColorSpace;
	const hud = new THREE.Mesh(
		new THREE.PlaneGeometry(0.96, 0.36),
		new THREE.MeshBasicMaterial({ map: hudTexture, transparent: true, depthTest: false, fog: false }),
	);
	hud.position.set(0, -0.32, -1.2);
	hud.renderOrder = 999;
	hud.visible = false;
	camera.add(hud);
	let hudLines: string[] = [];
	const drawHud = () => {
		const g = hudCanvas.getContext('2d');
		if (!g) return;
		g.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
		g.fillStyle = 'rgba(39, 27, 21, 0.9)';
		g.strokeStyle = '#ac8659';
		g.lineWidth = 4;
		g.beginPath();
		g.roundRect(4, 4, hudCanvas.width - 8, hudCanvas.height - 8, 28);
		g.fill();
		g.stroke();
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		const size = hudLines.length > 4 ? 34 : 40;
		const step = size * 1.35;
		const top = hudCanvas.height / 2 - ((hudLines.length - 1) * step) / 2;
		hudLines.forEach((line, index) => {
			g.font = `${index === 0 ? '600 ' : ''}${size}px serif`;
			g.fillStyle = index === 0 ? '#f5e8cf' : '#f3d5a0';
			g.fillText(line, hudCanvas.width / 2, top + index * step, hudCanvas.width - 60);
		});
		hudTexture.needsUpdate = true;
	};
	const buttonsDown = new Map<string, boolean>();
	let snapped = false;
	/** The controllers' sticks walk and turn; their buttons do what E, C and the page's buttons do. */
	const readControllers = () => {
		const session = renderer.xr.getSession();
		if (!session) return;
		let moveX = 0;
		let moveY = 0;
		for (const source of session.inputSources) {
			const pad = source.gamepad;
			if (!pad || (source.handedness !== 'left' && source.handedness !== 'right')) continue;
			const stickX = pad.axes[2] ?? pad.axes[0] ?? 0;
			const stickY = pad.axes[3] ?? pad.axes[1] ?? 0;
			if (source.handedness === 'left') {
				if (Math.hypot(stickX, stickY) > 0.18) {
					moveX = stickX;
					moveY = -stickY;
				}
			} else if (Math.abs(stickX) > 0.7) {
				// a snap turn per flick, to be easy on the stomach
				if (!snapped && mode !== 'game') turnRig(-Math.sign(stickX) * THREE.MathUtils.degToRad(30));
				snapped = true;
			} else if (Math.abs(stickX) < 0.3) snapped = false;
			// xr-standard: 4 is A or X, 5 is B or Y
			([[4, 'a'], [5, 'b']] as const).forEach(([index, name]) => {
				const key = `${source.handedness}-${name}`;
				const down = !!pad.buttons[index]?.pressed;
				if (down && !buttonsDown.get(key)) pressed(source.handedness as 'left' | 'right', name);
				buttonsDown.set(key, down);
			});
		}
		joystick.x = moveX;
		joystick.y = moveY;
	};
	const pressed = (hand: 'left' | 'right', name: 'a' | 'b') => {
		if (hand === 'right' && name === 'a') {
			if (mode === 'game') options.onVrAction('primary');
			else interact();
		} else if (hand === 'right' && name === 'b') {
			if (mode === 'game') leaveGame();
			else if (table) options.onVrSit(table, 'puzzles');
		} else if (hand === 'left' && name === 'a') {
			if (mode === 'game') options.onVrAction('secondary');
			else if (talking && room === talking) temple.turnPage(talking, 1);
		} else if (hand === 'left' && name === 'b') {
			if (mode !== 'game' && table) options.onVrSit(table, 'game');
		}
	};
	renderer.xr.addEventListener('sessionstart', () => {
		const floorless = renderer.xr.getSession()?.enabledFeatures?.includes('local-floor') === false;
		xrActive = true;
		const { x, z } = camera.position;
		const yaw = camera.rotation.y;
		camera.clearViewOffset();
		framed = null;
		camera.position.set(0, 0, 0);
		camera.rotation.set(0, 0, 0);
		rig.position.set(x, floorless ? EYE : 0, z);
		rig.rotation.set(0, yaw, 0);
		rig.add(camera);
		scene.add(rig);
		hud.visible = true;
		drawHud();
		talk(null);
		setMode('drag');
		options.onVR(true);
	});
	renderer.xr.addEventListener('sessionend', () => {
		if (!xrActive) return;
		const at = headWorld().clone();
		const yaw = headYaw();
		xrActive = false;
		rig.remove(camera);
		scene.remove(rig);
		hud.visible = false;
		camera.position.set(at.x, EYE, at.z);
		camera.rotation.set(0, yaw, 0);
		const entry = game;
		if (entry) leaveGame();
		setMode('paused');
		options.onVR(false);
		resize();
	});
	const vrSupported = async () => !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-vr').catch(() => false));
	const enterVR = async () => {
		if (xrActive || !navigator.xr || mode === 'game') return;
		renderer.xr.enabled = true;
		renderer.xr.setReferenceSpaceType('local-floor');
		const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
		await renderer.xr.setSession(session);
	};

	let previous = 0;
	renderer.setAnimationLoop((time) => {
		const dt = Math.min((time - previous) / 1000, 0.05);
		previous = time;
		const walking = mode !== 'game' && !tween;
		if (xrActive) readControllers();
		const forward = walking ? Math.max(-1, Math.min(1, Number(held.has('KeyW')) - Number(held.has('KeyS')) + joystick.y)) : 0;
		const right = walking ? Math.max(-1, Math.min(1, Number(held.has('KeyD')) - Number(held.has('KeyA')) + joystick.x)) : 0;
		const { x, z } = standingAt();
		if (forward || right) {
			needsRender = true;
			const yaw = xrActive ? headYaw() : camera.rotation.y;
			// the keys give a full step, a joystick or a stick as much as it is pushed
			const length = Math.hypot(forward, right);
			const travel = (SPEED * dt * Math.min(1, length)) / length;
			const dx = (right * Math.cos(yaw) - forward * Math.sin(yaw)) * travel;
			const dz = (-forward * Math.cos(yaw) - right * Math.sin(yaw)) * travel;
			const mover = xrActive ? rig.position : camera.position;
			// Test axes independently so walking at an angle slides along the stone.
			if (!temple.blocked(x + dx, z)) mover.x += dx;
			if (!temple.blocked(standingAt().x, z + dz)) mover.z += dz;
		}
		const here = standingAt();
		const nextRoom = temple.roomAt(here.x, here.z);
		if (room !== nextRoom) {
			room = nextRoom;
			options.onRoom(room);
		}
		const nextNear = temple.keeperNear(here.x, here.z);
		if (near !== nextNear) {
			near = nextNear;
			options.onNear(near);
		}
		const nextTable = mode === 'game' ? null : temple.tableNear(here.x, here.z);
		if (table !== nextTable) {
			table = nextTable;
			options.onTable(table);
		}
		if (tween) {
			tween.t = Math.min(1, tween.t + dt / tween.seconds);
			const eased = tween.t * tween.t * (3 - 2 * tween.t);
			camera.position.lerpVectors(tween.fromPosition, tween.toPosition, eased);
			camera.quaternion.slerpQuaternions(tween.fromRotation, tween.toRotation, eased);
			if (tween.t >= 1) {
				const done = tween.done;
				tween = null;
				done?.();
			}
		}
		sky.position.copy(here);
		const open = THREE.MathUtils.clamp((here.z - FRONT + 4) / 6, 0, 1);
		if (open !== outdoors) {
			outdoors = open;
			fog.color.lerpColors(indoorFog, outdoorFog, open);
			fog.density = THREE.MathUtils.lerp(0.037, 0.008, open);
		}
		// the keepers breathe and turn, so the hall is drawn every frame
		temple.animate(time / 1000, dt, here, talking);
		renderer.render(scene, camera);
		needsRender = false;
	});

	return {
		enter,
		write: (slug, text) => temple.write(slug, text),
		setPageSeconds: (seconds) => (temple.pageSeconds = seconds),
		setFontSize: (size) => temple.setFontSize(size),
		setRoomProgress: (slug, read, solved) => temple.setRoomProgress(slug, read, solved),
		leaveGame,
		setInsets(top, bottom) {
			if (insets.top === top && insets.bottom === bottom) return;
			insets = { top, bottom };
			// once seated, the view holds still: a hint or a message changing the card's height must not
			// move the camera; only a resized window frames the board again
			if (framed && settled) return;
			reframe?.();
		},
		setMove(x, y) {
			if (touch && mode === 'drag') {
				joystick.x = x;
				joystick.y = y;
			}
		},
		interact,
		sit,
		turnPage(direction) {
			if (talking && room === talking && mode !== 'game') temple.turnPage(talking, direction);
		},
		pause() {
			if (mode === 'drag') setMode('paused');
		},
		vrSupported,
		enterVR,
		setVrText(lines) {
			hudLines = lines;
			if (xrActive) drawHud();
		},
		offerDraw: () => void offerDraw(),
		startGame: (slug) => void startGame(slug, 'game'),
		startPuzzles: (slug) => void startGame(slug, 'puzzle'),
		showPosition: (position) => void showPosition(position),
		dispose() {
			if (settleTimer) clearTimeout(settleTimer);
			pieces.dispose();
			events.abort();
			renderer.xr.getSession()?.end().catch(() => undefined);
			controllers.forEach(({ line }) => {
				line.geometry.dispose();
				(line.material as Three.Material).dispose();
			});
			hud.geometry.dispose();
			(hud.material as Three.Material).dispose();
			hudTexture.dispose();
			if (document.pointerLockElement === canvas) document.exitPointerLock();
			observer.disconnect();
			renderer.setAnimationLoop(null);
			temple.dispose();
			sky.geometry.dispose();
			(sky.material as Three.Material).dispose();
			skyMap.dispose();
			renderer.dispose();
			canvas.remove();
		},
	};
}

function buildTemple(THREE: ThreeModule, scene: Three.Scene, options: WorldOptions, models: WorldModels) {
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
	for (const shape of [gable, bowl, ember, urn]) resources.add(shape);

	// the keeper of each room: a robed sage who breathes, sways, turns to the visitor and talks
	const chiton = new THREE.LatheGeometry(
		[[0, 0], [0.3, 0], [0.29, 0.08], [0.23, 0.75], [0.2, 1.15], [0.25, 1.38], [0.21, 1.47], [0.07, 1.52], [0, 1.52]].map(([r, y]) => new THREE.Vector2(r, y)),
		28,
	);
	const face = new THREE.SphereGeometry(0.13, 20, 14);
	const hair = new THREE.SphereGeometry(0.14, 20, 10, 0, Math.PI * 2, 0, Math.PI / 1.9);
	const beard = new THREE.ConeGeometry(0.1, 0.22, 12);
	const sleeve = new THREE.CylinderGeometry(0.06, 0.07, 0.56, 10);
	const hand = new THREE.SphereGeometry(0.055, 10, 8);
	const sash = new THREE.BoxGeometry(0.1, 0.95, 0.05);
	const scroll = new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10);
	for (const shape of [chiton, face, hair, beard, sleeve, hand, sash, scroll]) resources.add(shape);
	const cloth = material(0xeee3cf);
	const skin = material(0xc99474);
	const grey = material(0x8a8079);
	const parchment = material(0xe9d3a6);
	const keepers: Keeper[] = [];
	const tables = new Map<string, TableSpot>();
	/** Each room's wall plaque and its title texture, so a talk can write the lesson over it. */
	const scrolls = new Map<string, { mesh: Three.Mesh; map: Three.Texture }>();
	let written: { slug: string; map: Three.Texture; text: ScrollText; pages: PageLine[][]; page: number; since: number } | null = null;
	let clock = 0;
	let fontSize = options.fontSize;
	/** Draws one page of the lesson on the room's parchment. */
	const showPage = (entry: NonNullable<typeof written>) => {
		const scroll = scrolls.get(entry.slug);
		if (!scroll) return;
		const map = texture(drawPage(entry.text, entry.pages[entry.page], entry.page, entry.pages.length, fontSize));
		(scroll.mesh.material as Three.MeshStandardMaterial).map = map;
		entry.map.dispose();
		resources.delete(entry.map);
		entry.map = map;
		if (entry.page === entry.pages.length - 1) options.onRead(entry.slug);
	};
	const keeper = (slug: string, accent: Three.Material, x: number, z: number, yaw: number) => {
		const root = new THREE.Group();
		root.position.set(x, 0, z);
		root.rotation.y = yaw;
		scene.add(root);
		const body = new THREE.Group();
		root.add(body);
		const sage = modelCopy(models, 'characters/keeper-sage');
		let neck: Three.Object3D;
		let left: Three.Object3D;
		let right: Three.Object3D;
		if (sage) {
			// the model's nodes head, arm-left and arm-right keep the breathing and the gestures; its sash takes the room's colour
			body.add(sage);
			neck = sage.getObjectByName('head') ?? new THREE.Group();
			left = sage.getObjectByName('arm-left') ?? new THREE.Group();
			right = sage.getObjectByName('arm-right') ?? new THREE.Group();
			const sashMesh = sage.getObjectByName('sash') as Three.Mesh | undefined;
			if (sashMesh) sashMesh.material = accent;
		} else {
			mesh(chiton, cloth, 0, 0, 0, body);
			// the coloured cloak over one shoulder, in the colour of the room
			const cloak = mesh(sash, accent, 0.04, 1.0, 0.2, body);
			cloak.rotation.z = 0.45;
			neck = new THREE.Group();
			neck.position.y = 1.52;
			body.add(neck);
			mesh(face, skin, 0, 0.15, 0, neck);
			mesh(hair, grey, 0, 0.17, -0.015, neck);
			const chin = mesh(beard, grey, 0, 0.02, 0.07, neck);
			chin.rotation.x = Math.PI;
			const shoulder = (sideX: number) => {
				const joint = new THREE.Group();
				joint.position.set(sideX * 0.24, 1.4, 0);
				body.add(joint);
				mesh(sleeve, cloth, 0, -0.28, 0, joint);
				mesh(hand, skin, 0, -0.58, 0, joint);
				return joint;
			};
			left = shoulder(-1);
			right = shoulder(1);
			// a scroll of the lesson in the left hand
			const held = mesh(scroll, parchment, 0, -0.6, 0.06, left);
			held.rotation.x = Math.PI / 2;
		}
		walls.push({ x, z, width: 0.7, depth: 0.7 });
		keepers.push({ slug, root, body, neck, left, right, x, z, yaw, facing: yaw, phase: keepers.length * 1.7, home: { x, z }, goal: null });
	};
	// ---------- the candles over the doors
	const LEDGE = 3.18;
	const wax = new THREE.CylinderGeometry(0.05, 0.055, 0.3, 14);
	const dish = new THREE.CylinderGeometry(0.11, 0.08, 0.04, 16);
	const wick = new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6);
	const tongue = new THREE.SphereGeometry(0.045, 12, 10);
	tongue.scale(1, 2.2, 1);
	const halo = (inner: string, outer: string) => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 64;
		const context = canvas.getContext('2d')!;
		const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
		gradient.addColorStop(0, inner);
		gradient.addColorStop(0.35, outer);
		gradient.addColorStop(1, 'rgba(0,0,0,0)');
		context.fillStyle = gradient;
		context.fillRect(0, 0, 64, 64);
		const map = new THREE.CanvasTexture(canvas);
		resources.add(map);
		const result = new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
		resources.add(result);
		return result;
	};
	const fires = {
		warm: { flame: new THREE.MeshBasicMaterial({ color: 0xffc35a }), glow: halo('rgba(255,236,170,1)', 'rgba(255,150,40,0.45)') },
		blue: { flame: new THREE.MeshBasicMaterial({ color: 0x6cc8ff }), glow: halo('rgba(225,245,255,1)', 'rgba(60,140,255,0.5)') },
	};
	const candleWax = material(0xf1e4c8);
	const soot = material(0x2a2018);
	for (const item of [wax, dish, wick, tongue, fires.warm.flame, fires.blue.flame]) resources.add(item);
	const candles = new Map<string, { read: Candle; solved: Candle }>();
	const candle = (x: number, z: number, fire: keyof typeof fires): Candle => {
		if (!place('props/candle-dish', x, LEDGE, z)) {
			mesh(dish, gold, x, LEDGE + 0.02, z);
			mesh(wax, candleWax, x, LEDGE + 0.19, z);
			mesh(wick, soot, x, LEDGE + 0.36, z);
		}
		// the flame and its glow are hidden until the candle is lit
		const lit = new THREE.Group();
		lit.position.set(x, LEDGE + 0.43, z);
		lit.visible = false;
		const tip = mesh(tongue, fires[fire].flame, 0, 0, 0, lit);
		const glow = new THREE.Sprite(fires[fire].glow);
		glow.scale.set(0.55, 0.55, 1);
		lit.add(glow);
		scene.add(lit);
		return { lit, tip, glow, phase: Math.random() * 10 };
	};

	/** Puts the model of a slot where its placeholder stood, or says there is none. */
	const place = (id: string, x: number, y: number, z: number) => {
		const copy = modelCopy(models, id);
		if (!copy) return false;
		copy.position.set(x, y, z);
		scene.add(copy);
		return true;
	};
	const knocker = new THREE.TorusGeometry(0.09, 0.018, 8, 20);
	resources.add(knocker);
	const column = (x: number, z: number) => {
		if (!place('architecture/column-doric', x, 0, z)) {
			box(shadowStone, x, 0.1, z, 0.78, 0.2, 0.78);
			box(marble, x, 0.24, z, 0.66, 0.16, 0.66);
			mesh(fluted, marble, x, 2.45, z);
			box(marble, x, 4.65, z, 0.67, 0.2, 0.67);
			box(ivory, x, 4.81, z, 0.8, 0.15, 0.8);
		}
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
	// ---------- the way out: a double door in the front wall, and the street before the temple
	const outside = buildOutside();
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
			// two candles on the lintel, either side of the name: the lesson read, and its puzzles solved
			const ledgeX = x - side * 0.3;
			candles.set(lesson.slug, {
				read: candle(ledgeX, z - side * 1.48, 'warm'),
				solved: candle(ledgeX, z + side * 1.48, 'blue'),
			});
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
			const wallPlaque = plaque(lesson.title, lesson.passed, outerX - side * 0.251, 2.78, z, yaw, 3.5);
			scrolls.set(lesson.slug, { mesh: wallPlaque, map: (wallPlaque.material as Three.MeshStandardMaterial).map! });
			// the board table stands in the middle of the room
			const tableX = centerX;
			if (!place('furniture/chess-table', tableX, 0, z)) {
				box(shadowStone, tableX, 0.1, z, 1.34, 0.2, 1.34);
				box(marble, tableX, 0.54, z, 0.86, 0.94, 0.86);
				box(dark, tableX, 1.025, z, 1.21, 0.1, 1.21);
			}
			walls.push({ x: tableX, z, width: 1.34, depth: 1.34 });
			const board = mesh(plane, squares, tableX, 1.077, z);
			board.rotation.x = -Math.PI / 2;
			board.scale.set(BOARD_SIZE, BOARD_SIZE, 1);
			// the door side of the table is towards the hall: forward from there is +side along x
			tables.set(lesson.slug, { x: tableX, z, side, board });
			for (const offset of [-(BAY / 2 - 0.9), BAY / 2 - 0.9]) {
				const urnX = outerX - side * 0.53;
				box(marble, urnX, 0.24, z + offset, 0.68, 0.48, 0.68);
				if (!place('props/urn', urnX, 0.48, z + offset)) mesh(urn, red, urnX, 0.48, z + offset);
				walls.push({ x: urnX, z: z + offset, width: 0.68, depth: 0.68 });
			}
			// the keeper waits on the other side of the table, facing the door
			keeper(lesson.slug, accent, centerX - side * 0.4, z + 1.9, -side * Math.PI / 2);
		}
	}

	function buildOutside() {
		const half = DOORWAY / 2;
		const facade = HALL + DEPTH + 0.3;
		// the front wall, its doorway open up to the lintel
		for (const side of [-1, 1]) {
			const inner = half;
			const outer = hallWidth / 2 + 0.15;
			wall(side * (inner + outer) / 2, FRONT, outer - inner, 0.3);
			// the temple's face runs on past the hall, in front of the first rooms
			wall(side * (outer + facade) / 2, FRONT, facade - outer, 0.3);
		}
		box(limestone, 0, (DOOR_HEIGHT + HEIGHT) / 2, FRONT, DOORWAY, HEIGHT - DOOR_HEIGHT, 0.3);
		// the frame round the doorway, on both faces
		for (const face of [-1, 1]) {
			const z = FRONT + face * 0.17;
			box(marble, 0, DOOR_HEIGHT + 0.12, z, DOORWAY + 0.5, 0.24, 0.06);
			for (const side of [-1, 1]) box(marble, side * (half + 0.13), DOOR_HEIGHT / 2, z, 0.26, DOOR_HEIGHT, 0.06);
		}
		plaque(options.heading, false, 0, DOOR_HEIGHT + 0.85, FRONT + 0.2, 0, 4.2);

		// two bronze-studded wooden leaves that swing outwards as the visitor comes near
		const wood = material(0x5b3a24);
		const leaves: Three.Group[] = [];
		for (const side of [-1, 1]) {
			const hinge = new THREE.Group();
			hinge.position.set(side * half, 0, FRONT);
			scene.add(hinge);
			const leaf = -side * half / 2;
			box(wood, leaf, DOOR_HEIGHT / 2, 0, half - 0.02, DOOR_HEIGHT - 0.02, 0.1, hinge);
			for (const y of [0.9, 2.6]) box(gold, leaf, y, 0, half - 0.2, 0.07, 0.13, hinge);
			for (const face of [-1, 1]) {
				const ring = mesh(knocker, gold, -side * (half - 0.22), 1.35, face * 0.08, hinge);
				ring.rotation.y = Math.PI / 2;
			}
			leaves.push(hinge);
		}
		// where the open leaves stand, against the outer face of the wall
		for (const side of [-1, 1]) walls.push({ x: side * (half + 0.05), z: FRONT + half / 2 + 0.15, width: 0.16, depth: half });

		// the porch: six columns under a pediment
		const porch = 2.8;
		for (const x of [-6.1, -4, -1.9, 1.9, 4, 6.1]) column(x, FRONT + porch);
		const porchFloor = mesh(plane, floor, 0, 0.004, FRONT + porch / 2 + 0.3);
		porchFloor.rotation.x = -Math.PI / 2;
		porchFloor.scale.set(14.4, porch + 0.6, 1);
		box(shadowStone, 0, 0.06, FRONT + porch + 0.55, 14.6, 0.12, 0.5);
		box(marble, 0, 5.2, FRONT + porch / 2, 14, 0.7, porch + 0.8);
		box(red, 0, 5.2, FRONT + porch + 0.42, 14, 0.18, 0.02);
		const pediment = new THREE.Shape();
		pediment.moveTo(-7.2, 0);
		pediment.lineTo(7.2, 0);
		pediment.lineTo(0, 1.9);
		pediment.closePath();
		const gableShape = new THREE.ExtrudeGeometry(pediment, { depth: porch + 0.8, bevelEnabled: false });
		resources.add(gableShape);
		mesh(gableShape, limestone, 0, 5.55, FRONT - 0.4);
		const tympanum = new THREE.ShapeGeometry(pediment);
		resources.add(tympanum);
		const inset = mesh(tympanum, blue, 0, 5.75, FRONT + porch + 0.41);
		inset.scale.set(0.82, 0.7, 1);

		// the ground: grass, a paved way from the steps, cypresses and a fountain
		const grass = mesh(plane, material(0x7d9454, texture(grassCanvas(), 30, 30)), 0, -0.02, FRONT + 30);
		grass.rotation.x = -Math.PI / 2;
		grass.scale.set(110, 60, 1);
		const way = mesh(plane, material(0xd8c4a2, texture(marbleTiles(), 1.5, 12)), 0, -0.005, FRONT + porch + 13.5);
		way.rotation.x = -Math.PI / 2;
		way.scale.set(3, 25, 1);
		const bark = material(0x5a4030);
		const needles = material(0x2f4a2c);
		const trunk = new THREE.CylinderGeometry(0.12, 0.16, 1, 8);
		const crown = new THREE.ConeGeometry(0.75, 4.6, 10);
		resources.add(trunk).add(crown);
		for (let z = FRONT + 7; z <= FRONT + 31; z += 4.5) {
			for (const x of [-4, 4]) {
				mesh(trunk, bark, x, 0.5, z);
				mesh(crown, needles, x, 3.1, z);
				walls.push({ x, z, width: 0.6, depth: 0.6 });
			}
		}
		const basin = new THREE.CylinderGeometry(2.1, 2.3, 0.6, 32);
		const pool = new THREE.CircleGeometry(1.9, 32);
		const spout = new THREE.CylinderGeometry(0.16, 0.24, 1.6, 12);
		resources.add(basin).add(pool).add(spout);
		const fountainZ = FRONT + 21;
		mesh(basin, marble, 9, 0.3, fountainZ);
		const water = mesh(pool, material(0x4f8fb0), 9, 0.56, fountainZ);
		water.rotation.x = -Math.PI / 2;
		mesh(spout, marble, 9, 1.1, fountainZ);
		walls.push({ x: 9, z: fountainZ, width: 4.4, depth: 4.4 });
		// the edges of the square: an unseen fence well inside the fog
		const farZ = FRONT + 34;
		walls.push({ x: 0, z: farZ, width: 44, depth: 0.4 });
		for (const side of [-1, 1]) walls.push({ x: side * 21, z: (FRONT + farZ) / 2, width: 0.4, depth: farZ - FRONT });
		return { leaves };
	}
	// how far the door stands open, 0 shut to 1 wide open
	let doorOpen = 0;

	return {
		blocked(x: number, z: number) {
			// the shut door closes the doorway; it opens before the visitor gets there
			if (doorOpen < 0.6 && Math.abs(x) < DOORWAY / 2 && Math.abs(z - FRONT) < 0.15 + RADIUS) return true;
			return walls.some((wall) => Math.abs(x - wall.x) < wall.width / 2 + RADIUS && Math.abs(z - wall.z) < wall.depth / 2 + RADIUS);
		},
		roomAt(x: number, z: number) {
			if (Math.abs(x) <= HALL + 0.15 || z >= 0 || z <= back) return null;
			return options.lessons[Math.floor(-z / BAY) * 2 + Number(x > 0)]?.slug ?? null;
		},
		/** Set from the World's settings: 30, 60, 120 or 180. */
		pageSeconds: options.pageSeconds,
		/** Turns the open parchment a page on or back; the timer then starts again from that page. */
		turnPage(slug: string, step: number) {
			if (!written || written.slug !== slug) return;
			const page = Math.min(Math.max(written.page + step, 0), written.pages.length - 1);
			written.since = clock;
			if (page === written.page) return;
			written.page = page;
			showPage(written);
		},
		/** A new size lays the open lesson out again, on the page that holds what was on screen. */
		setFontSize(size: number) {
			fontSize = size;
			if (!written) return;
			const before = written.page / Math.max(1, written.pages.length - 1);
			written.pages = paginate(written.text, fontSize);
			written.page = Math.round(before * (written.pages.length - 1));
			showPage(written);
		},
		write(slug: string, text: ScrollText | null) {
			// one parchment at a time: the last one goes back to its title first
			if (written) {
				const previous = scrolls.get(written.slug);
				if (previous) {
					(previous.mesh.material as Three.MeshStandardMaterial).map = previous.map;
					previous.mesh.scale.set(3.5, 3.5 * 0.28, 1);
					previous.mesh.position.y = 2.78;
				}
				written.map.dispose();
				resources.delete(written.map);
				written = null;
			}
			const scroll = scrolls.get(slug);
			if (!text || !scroll) return;
			const pages = paginate(text, fontSize);
			const map = texture(drawPage(text, pages[0], 0, pages.length, fontSize));
			(scroll.mesh.material as Three.MeshStandardMaterial).map = map;
			// unrolled: it covers the coloured panel, between the floor border and the frieze
			scroll.mesh.scale.set(3.7, 2.5, 1);
			scroll.mesh.position.y = 2.35;
			written = { slug, map, text, pages, page: 0, since: clock };
			// a lesson that fits on one page is read as soon as it is written
			if (pages.length === 1) options.onRead(slug);
		},
		/** The table the visitor stands close enough to, if any. */
		tableNear(x: number, z: number) {
			for (const [slug, spot] of tables) if (Math.hypot(spot.x - x, spot.z - z) < TABLE_DISTANCE) return slug;
			return null;
		},
		table(slug: string) {
			return tables.get(slug) ?? null;
		},
		/** Sends a keeper walking to a spot, or home (null). */
		sendKeeper(slug: string, x: number | null, z?: number) {
			const item = keepers.find((entry) => entry.slug === slug);
			if (item) item.goal = x === null ? { ...item.home, home: true } : { x, z: z ?? item.z, home: false };
		},
		/** The keeper the visitor stands close enough to talk to, if any. */
		setRoomProgress(slug: string, read: boolean, solved: boolean) {
			const pair = candles.get(slug);
			if (!pair) return;
			pair.read.lit.visible = read;
			pair.solved.lit.visible = solved;
		},
		keeperNear(x: number, z: number) {
			let best: Keeper | null = null;
			let bestDistance = TALK_DISTANCE;
			for (const item of keepers) {
				const distance = Math.hypot(item.x - x, item.z - z);
				if (distance < bestDistance) {
					best = item;
					bestDistance = distance;
				}
			}
			return best?.slug ?? null;
		},
		animate(seconds: number, dt: number, visitor: Three.Vector3, talking: string | null) {
			clock = seconds;
			// the door opens as the visitor comes near it, from either side, and closes behind them
			const wanted = Math.hypot(visitor.x, visitor.z - FRONT) < 3.4 ? 1 : 0;
			if (doorOpen !== wanted) {
				doorOpen = wanted ? Math.min(1, doorOpen + dt * 1.6) : Math.max(0, doorOpen - dt * 0.9);
				const swing = doorOpen * doorOpen * (3 - 2 * doorOpen) * 1.5;
				outside.leaves[0].rotation.y = -swing;
				outside.leaves[1].rotation.y = swing;
			}
			// the lesson goes on by itself: a new page every few seconds, and it stays on the last one
			if (written && written.page < written.pages.length - 1 && seconds - written.since >= this.pageSeconds) {
				written.page++;
				written.since = seconds;
				showPage(written);
			}
			// lit candles flicker
			for (const pair of candles.values()) {
				for (const item of [pair.read, pair.solved]) {
					if (!item.lit.visible) continue;
					const t = seconds * 9 + item.phase;
					item.tip.scale.set(1 + Math.sin(t * 1.3) * 0.08, 1 + Math.sin(t) * 0.14 + Math.sin(t * 2.7) * 0.06, 1);
					const glow = 0.55 + Math.sin(t * 0.8) * 0.04;
					item.glow.scale.set(glow, glow, 1);
				}
			}
			for (const item of keepers) {
				const distance = Math.hypot(item.x - visitor.x, item.z - visitor.z);
				// only the keepers close enough to be seen move
				if (distance > 22) continue;
				const t = seconds + item.phase;
				const speaking = item.slug === talking;
				// breathing and a slow sway
				item.body.scale.y = 1 + Math.sin(t * 1.9) * 0.012;
				item.body.rotation.z = Math.sin(t * 0.7) * 0.025;
				item.neck.rotation.x = Math.sin(t * 0.9) * 0.05 + (speaking ? Math.sin(t * 5) * 0.04 : 0);
				// walking to the table or back home, facing the way they go
				let walkingTo: number | null = null;
				if (item.goal) {
					const dx = item.goal.x - item.x;
					const dz = item.goal.z - item.z;
					const left = Math.hypot(dx, dz);
					const step = Math.min(left, dt * 1.3);
					if (left > 0.01) {
						item.x += (dx / left) * step;
						item.z += (dz / left) * step;
						item.root.position.set(item.x, 0, item.z);
						walkingTo = Math.atan2(dx, dz);
						item.body.position.y = Math.abs(Math.sin(t * 7)) * 0.03;
					} else {
						item.goal = null;
						item.body.position.y = 0;
					}
				}
				// turn towards a visitor who comes close, back to the door when they leave
				const target = walkingTo ?? (distance < 6 ? Math.atan2(visitor.x - item.x, visitor.z - item.z) : item.yaw);
				let turn = target - item.facing;
				turn = Math.atan2(Math.sin(turn), Math.cos(turn));
				item.facing += turn * Math.min(1, dt * 2.5);
				item.root.rotation.y = item.facing;
				// arms hang and swing a little; the right one gestures while speaking
				item.left.rotation.z = -0.12 + Math.sin(t * 0.8) * 0.03;
				item.left.rotation.x = -0.55;
				item.right.rotation.z = 0.12 - Math.sin(t * 0.8) * 0.03;
				item.right.rotation.x = speaking ? -1.1 + Math.sin(t * 3.2) * 0.35 : Math.sin(t * 0.6) * 0.06;
			}
		},
		dispose() {
			resources.forEach((resource) => resource.dispose());
		},
	};
}

interface Keeper {
	slug: string;
	root: Three.Group;
	body: Three.Group;
	neck: Three.Object3D;
	left: Three.Object3D;
	right: Three.Object3D;
	x: number;
	z: number;
	/** Facing the door when nobody is near. */
	yaw: number;
	facing: number;
	/** Offsets the motion, so the keepers do not move in step. */
	phase: number;
	/** Where the keeper waits for visitors. */
	home: { x: number; z: number };
	/** Where the keeper is walking to, if anywhere. */
	goal: { x: number; z: number; home: boolean } | null;
}

/** The marks on a table board: the last move, the picked piece, its free squares and its captures. */
type MarkKind = 'last' | 'selected' | 'target' | 'capture' | 'hint' | 'clue';

/** a1 is a dark square. */
function isDark(square: string): boolean {
	return (square.charCodeAt(0) - 97 + Number(square[1]) - 1) % 2 === 0;
}

/** A candle over a door: its flame and glow show while it is lit. */
interface Candle {
	lit: Three.Group;
	tip: Three.Mesh;
	glow: Three.Sprite;
	phase: number;
}

/** A room's chess table: the board's centre and which way the room opens. */
interface TableSpot {
	x: number;
	z: number;
	/** +1 for the rooms right of the hall, −1 for those on the left. */
	side: number;
	board: Three.Mesh;
}

/**
 * Staunton pieces for the table boards, turned on a lathe and sized to their squares, plus the flat
 * marks for the last move, the picked piece and its legal squares.
 */
function pieceFactory(THREE: ThreeModule, models: WorldModels) {
	const scale = SQUARE * 1.05;
	const resources: (Three.BufferGeometry | Three.Material)[] = [];
	const turned = (points: number[][]) => {
		const geometry = new THREE.LatheGeometry(points.map(([radius, y]) => new THREE.Vector2(radius * scale, y * scale)), 24);
		resources.push(geometry);
		return geometry;
	};
	const base = [[0, 0], [0.36, 0], [0.36, 0.08], [0.3, 0.12], [0.3, 0.16], [0.22, 0.2]];
	// small solid parts, placed in piece units: the king's cross, the queen's crown, the rook's merlons
	const block = (width: number, height: number, depth: number, x: number, y: number, z: number) => {
		const geometry = new THREE.BoxGeometry(width * scale, height * scale, depth * scale);
		geometry.translate(x * scale, y * scale, z * scale);
		resources.push(geometry);
		return geometry;
	};
	const ball = (radius: number, x: number, y: number, z: number) => {
		const geometry = new THREE.SphereGeometry(radius * scale, 14, 10);
		geometry.translate(x * scale, y * scale, z * scale);
		resources.push(geometry);
		return geometry;
	};
	const around = (count: number, radius: number, make: (x: number, z: number) => Three.BufferGeometry) =>
		Array.from({ length: count }, (_, index) => {
			const angle = (index / count) * Math.PI * 2;
			return make(Math.cos(angle) * radius, Math.sin(angle) * radius);
		});
	// each piece has its own height and its own top, so they read apart even from above:
	// pawn (a ball) < rook (a tower with merlons) < bishop (a pointed mitre) < queen (a crown) < king (a cross)
	const shapes: Record<string, Three.BufferGeometry[]> = {
		p: [turned([...base, [0.13, 0.42], [0.2, 0.46], [0.2, 0.5], [0.12, 0.54]]), ball(0.17, 0, 0.66, 0)],
		r: [
			turned([...base, [0.22, 0.6], [0.29, 0.64], [0.29, 0.84], [0, 0.84]]),
			...around(4, 0.21, (x, z) => block(0.14, 0.14, 0.14, x, 0.9, z)),
		],
		b: [
			turned([...base, [0.12, 0.66], [0.21, 0.7], [0.21, 0.74], [0.13, 0.78], [0.19, 0.9], [0.17, 1.0], [0.09, 1.1], [0, 1.14]]),
			ball(0.06, 0, 1.18, 0),
		],
		q: [
			turned([...base, [0.13, 0.86], [0.25, 0.9], [0.25, 0.94], [0.15, 0.98], [0.28, 1.14], [0.18, 1.12], [0, 1.1]]),
		],
		k: [
			turned([...base, [0.15, 0.92], [0.27, 0.96], [0.27, 1.0], [0.17, 1.04], [0.23, 1.18], [0.12, 1.22], [0.12, 1.26], [0, 1.27]]),
		],
		n: [turned([...base, [0.2, 0.3], [0.24, 0.34], [0, 0.34]])],
	};
	// gilded tops: the king's cross and the queen's crown, the two pieces that are told apart first
	const gilded: Record<string, Three.BufferGeometry[]> = {
		// the arm runs across the board, so the cross faces both players
		k: [block(0.11, 0.42, 0.11, 0, 1.47, 0), block(0.11, 0.11, 0.36, 0, 1.52, 0)],
		q: [...around(8, 0.25, (x, z) => ball(0.06, x, 1.19, z)), ball(0.09, 0, 1.23, 0)],
	};
	// the slit in the bishop's mitre, in the other colour so it shows
	const slit = block(0.05, 0.17, 0.44, 0.07, 0.98, 0);
	// the knight's head: a horse's profile cut from a flat shape
	const head = new THREE.Shape();
	head.moveTo(-0.18, 0);
	head.lineTo(0.2, 0);
	head.quadraticCurveTo(0.26, 0.3, 0.12, 0.48);
	head.lineTo(0.3, 0.56);
	head.quadraticCurveTo(0.34, 0.66, 0.24, 0.72);
	head.lineTo(0.02, 0.8);
	head.lineTo(-0.06, 0.9);
	head.lineTo(-0.1, 0.78);
	head.quadraticCurveTo(-0.28, 0.6, -0.18, 0);
	const knight = new THREE.ExtrudeGeometry(head, { depth: 0.22, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
	knight.translate(0, 0.32, -0.11);
	knight.scale(scale, scale, scale);
	resources.push(knight);
	shapes['n'].push(knight);
	const NAMES: Record<string, string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };
	const colours = {
		w: new THREE.MeshStandardMaterial({ color: 0xf4ecdc, roughness: 0.35 }),
		b: new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.35 }),
	};
	const disc = new THREE.CircleGeometry(SQUARE * 0.18, 20);
	const square = new THREE.PlaneGeometry(SQUARE, SQUARE);
	// a ring at the edge of the square, round the piece standing on it
	const ring = new THREE.RingGeometry(SQUARE * 0.38, SQUARE * 0.49, 32);
	const markColours = {
		last: new THREE.MeshBasicMaterial({ color: 0xd6b94a, transparent: true, opacity: 0.45 }),
		selected: new THREE.MeshBasicMaterial({ color: 0x6fae57, transparent: true, opacity: 0.6 }),
		target: new THREE.MeshBasicMaterial({ color: 0x2f5a25, transparent: true, opacity: 0.55 }),
		hint: new THREE.MeshBasicMaterial({ color: 0x3f8fd8, transparent: true, opacity: 0.6 }),
		clue: new THREE.MeshBasicMaterial({ color: 0xf0a030, transparent: true, opacity: 0.85 }),
		capture: new THREE.MeshBasicMaterial({ color: 0x2f5a25, transparent: true, opacity: 0.6 }),
	};
	const gold = new THREE.MeshStandardMaterial({ color: 0xd1a740, roughness: 0.3, metalness: 0.6 });
	const labelShape = new THREE.PlaneGeometry(SQUARE * 0.3, SQUARE * 0.3);
	const labels = new Map<string, Three.MeshBasicMaterial>();
	const textures: Three.Texture[] = [];
	resources.push(colours.w, colours.b, gold, disc, square, ring, labelShape, ...Object.values(markColours));
	return {
		make(type: string, color: 'w' | 'b') {
			const group = new THREE.Group();
			const model = modelCopy(models, `pieces/chess-${NAMES[type] ?? 'pawn'}`);
			if (model) {
				// one light material per piece; black is the same model tinted dark
				model.traverse((node) => {
					const part = node as Three.Mesh;
					if (!part.isMesh) return;
					const tinted = (part.material as Three.MeshStandardMaterial).clone();
					if (color === 'b') tinted.color.multiply(new THREE.Color(0x3a3532));
					part.material = tinted;
				});
				group.add(model);
				return group;
			}
			for (const shape of shapes[type] ?? shapes['p']) group.add(new THREE.Mesh(shape, colours[color]));
			for (const shape of gilded[type] ?? []) group.add(new THREE.Mesh(shape, gold));
			if (type === 'b') group.add(new THREE.Mesh(slit, colours[color === 'w' ? 'b' : 'w']));
			return group;
		},
		/** A coordinate, a letter or a number, in the colour of the other squares so it shows. */
		label(text: string, onDark: boolean) {
			const key = `${text}${onDark ? 'd' : 'l'}`;
			let surface = labels.get(key);
			if (!surface) {
				const canvas = document.createElement('canvas');
				canvas.width = canvas.height = 64;
				const context = canvas.getContext('2d')!;
				context.fillStyle = onDark ? '#e7cca2' : '#634630';
				context.font = 'bold 48px sans-serif';
				context.textAlign = 'center';
				context.textBaseline = 'middle';
				context.fillText(text, 32, 34);
				const map = new THREE.CanvasTexture(canvas);
				map.colorSpace = THREE.SRGBColorSpace;
				surface = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
				labels.set(key, surface);
				resources.push(surface);
				textures.push(map);
			}
			return new THREE.Mesh(labelShape, surface);
		},
		mark(kind: MarkKind) {
			// the hinted piece gets an orange ring, so the piece itself stays in view
			const shape = kind === 'target' ? disc : kind === 'capture' || kind === 'clue' ? ring : square;
			const result = new THREE.Mesh(shape, markColours[kind]);
			result.rotation.x = -Math.PI / 2;
			return result;
		},
		dispose() {
			resources.forEach((resource) => resource.dispose());
			textures.forEach((map) => map.dispose());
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

const PAGE = { width: 2048, height: 1384, roll: 70, margin: 130 };
const PAGE_BOTTOM = PAGE.height - PAGE.roll - 110;
/** Where the text starts: below the speaker and the title, which grow with the text. */
const pageTop = (size: number) => PAGE.roll + 70 + size * 2;
const bodyFont = (size: number) => `${size}px Georgia, "Times New Roman", serif`;
const headingFont = (size: number) => `bold ${Math.round(size * 1.15)}px Georgia, serif`;

/** One line of a page, already wrapped and placed. */
interface PageLine {
	text: string;
	font: string;
	color: string;
	x: number;
	/** From the top of the text area. */
	y: number;
}

/** Wraps the whole lesson and cuts it into pages; a heading never ends a page alone. */
function paginate(text: ScrollText, size: number): PageLine[][] {
	const context = document.createElement('canvas').getContext('2d')!;
	const column = PAGE.width - PAGE.margin * 2;
	const height = PAGE_BOTTOM - pageTop(size);
	const line = size * 1.32;
	const BODY_FONT = bodyFont(size);
	const HEADING_FONT = headingFont(size);
	// one flat list of lines, each with the space it needs above it
	const flat: (PageLine & { gap: number; heading?: boolean })[] = [];
	for (const block of text.blocks) {
		if (block.heading) {
			context.font = HEADING_FONT;
			wrapAll(context, block.heading, column).forEach((value, index) =>
				flat.push({ text: value, font: HEADING_FONT, color: '#5a2e12', x: PAGE.margin, y: 0, gap: index ? 0 : size * 0.9, heading: true }),
			);
		}
		block.items.forEach((item, itemIndex) => {
			context.font = BODY_FONT;
			const indent = item.marker ? size * 1.5 : 0;
			wrapAll(context, item.text, column - indent).forEach((value, index) => {
				const marked = index === 0 && item.marker;
				flat.push({
					text: marked ? `${item.marker} ${value}` : value,
					font: BODY_FONT,
					color: '#2e1d10',
					x: PAGE.margin + indent - (marked ? context.measureText(`${item.marker} `).width : 0),
					y: 0,
					gap: index === 0 ? (itemIndex === 0 && block.heading ? size * 0.25 : size * 0.4) : 0,
				});
			});
		});
	}

	const pages: PageLine[][] = [[]];
	let y = 0;
	flat.forEach((entry, index) => {
		let page = pages[pages.length - 1];
		const gap = page.length ? entry.gap : 0;
		// a heading needs room for itself and the first line after it
		const needs = gap + line + (entry.heading && flat[index + 1] && !flat[index + 1].heading ? line : 0);
		if (page.length && y + needs > height) {
			page = [];
			pages.push(page);
			y = 0;
		}
		y += page.length ? entry.gap : 0;
		page.push({ text: entry.text, font: entry.font, color: entry.color, x: entry.x, y });
		y += line;
	});
	return pages;
}

/**
 * One page of the lesson on an old parchment: the keeper and the lesson title on top, the text, and
 * the page number at the bottom.
 */
function drawPage(text: ScrollText, lines: PageLine[], page: number, count: number, size: number): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = PAGE.width;
	canvas.height = PAGE.height;
	const context = canvas.getContext('2d')!;
	const { width, height, roll, margin } = PAGE;

	// aged paper: warm in the middle, darker and stained towards the edges
	const paper = context.createRadialGradient(width / 2, height / 2, height * 0.2, width / 2, height / 2, width * 0.62);
	paper.addColorStop(0, '#f3e1b6');
	paper.addColorStop(0.7, '#e3c68f');
	paper.addColorStop(1, '#b98f55');
	context.fillStyle = paper;
	context.fillRect(0, roll / 2, width, height - roll);
	// a few fixed stains, so the parchment always looks the same
	context.fillStyle = 'rgba(140, 95, 45, 0.08)';
	for (const [x, y, radius] of [[260, 300, 140], [1720, 420, 190], [1500, 1080, 160], [420, 1010, 120], [1040, 700, 260]]) {
		context.beginPath();
		context.arc(x, y, radius, 0, Math.PI * 2);
		context.fill();
	}
	// the rolled ends at the top and the bottom
	for (const y of [0, height - roll]) {
		const shade = context.createLinearGradient(0, y, 0, y + roll);
		shade.addColorStop(0, '#8a6334');
		shade.addColorStop(0.5, '#d9b679');
		shade.addColorStop(1, '#7a5428');
		context.fillStyle = shade;
		context.fillRect(0, y, width, roll);
	}

	context.textBaseline = 'top';
	// the header: who speaks, and which lesson
	context.fillStyle = '#7a4b22';
	context.font = `600 ${Math.round(size * 0.75)}px Georgia, serif`;
	context.fillText(text.speaker.toUpperCase(), margin, roll + 40, width - margin * 2);
	context.fillStyle = '#3a2414';
	context.font = `bold ${Math.round(size * 1.3)}px Georgia, serif`;
	context.fillText(text.title, margin, roll + 46 + size * 0.85, width - margin * 2);
	context.strokeStyle = 'rgba(90, 46, 18, 0.35)';
	context.lineWidth = 3;
	context.beginPath();
	context.moveTo(margin, pageTop(size) - 22);
	context.lineTo(width - margin, pageTop(size) - 22);
	context.stroke();

	for (const line of lines) {
		context.font = line.font;
		context.fillStyle = line.color;
		context.fillText(line.text, line.x, pageTop(size) + line.y);
	}

	// the page number, and a dot per page so the visitor sees how much is left
	context.fillStyle = '#7a4b22';
	context.font = `600 ${Math.round(Math.min(size, 44) * 0.8)}px Georgia, serif`;
	context.textAlign = 'right';
	context.fillText(`${page + 1} / ${count}`, width - margin, height - roll - 80);
	context.textAlign = 'left';
	for (let index = 0; index < count && count > 1; index++) {
		context.beginPath();
		context.arc(margin + 10 + index * 34, height - roll - 62, index === page ? 11 : 7, 0, Math.PI * 2);
		context.fillStyle = index <= page ? '#7a4b22' : 'rgba(122, 75, 34, 0.3)';
		context.fill();
	}
	return canvas;
}

/** Wraps text to a width, keeping every line. */
function wrapAll(context: CanvasRenderingContext2D, text: string, width: number): string[] {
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
	return lines;
}

/** One tile of the floor: four slabs, two light and two grey-veined. */
/** Short grass: green with lighter and darker blades. */
function grassCanvas(): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = 128;
	const context = canvas.getContext('2d')!;
	context.fillStyle = '#7d9454';
	context.fillRect(0, 0, 128, 128);
	for (let index = 0; index < 900; index++) {
		const light = 40 + Math.random() * 30;
		context.fillStyle = `hsl(${80 + Math.random() * 25}, 35%, ${light}%)`;
		context.fillRect(Math.random() * 128, Math.random() * 128, 1, 2 + Math.random() * 3);
	}
	return canvas;
}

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
