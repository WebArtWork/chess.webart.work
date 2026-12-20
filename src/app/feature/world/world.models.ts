import type * as Three from 'three';

type ThreeModule = typeof Three;

/** The models of the World that have a GLB, by asset id (see assetra.json at the repo root). */
export type WorldModels = Map<string, Three.Object3D>;

interface Point {
	x: number;
	y: number;
	z: number;
}

interface ModelSlot {
	id: string;
	kind: string;
	source?: { uri: string };
	bounds?: { min: Point; max: Point };
}

/**
 * Loads the GLB of every slot of assetra.json that has a `source`. A slot without one stays a placeholder:
 * the scene draws that object from code, so the World works with every slot empty and fills up as models arrive.
 */
export async function loadModels(THREE: ThreeModule): Promise<WorldModels> {
	const models: WorldModels = new Map();
	try {
		const response = await fetch('assetra.json');
		if (!response.ok) return models;
		const library = (await response.json()) as { metadata?: { properties?: { assetra?: { modelsDir?: string } } }; assets?: ModelSlot[] };
		const folder = library.metadata?.properties?.assetra?.modelsDir ?? '';
		const slots = (library.assets ?? []).filter((asset) => asset.kind === 'model' && asset.source?.uri);
		if (!slots.length) return models;
		const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
		const loader = new GLTFLoader();
		await Promise.all(
			slots.map(async (slot) => {
				try {
					// the models folder of the repo is served as /models
					const uri = slot.source!.uri;
					const path = folder && uri.startsWith(`${folder}/`) ? uri.slice(folder.length + 1) : uri;
					const gltf = await loader.loadAsync(`models/${path}`);
					checkFit(THREE, slot, gltf.scene);
					models.set(slot.id, gltf.scene);
				} catch (error) {
					console.warn(`The model ${slot.id} could not be loaded; its placeholder stays.`, error);
				}
			}),
		);
	} catch {
		// no library: every object stays a placeholder
	}
	return models;
}

/** A copy to put in the scene; materials are shared, so one GLB costs its textures once. */
export function modelCopy(models: WorldModels, id: string): Three.Object3D | null {
	return models.get(id)?.clone(true) ?? null;
}

/** The slot's acceptance check on bounds: no more than 5% over on any side, and not floating (3D ITKP). */
function checkFit(THREE: ThreeModule, slot: ModelSlot, root: Three.Object3D): void {
	if (!slot.bounds) return;
	const box = new THREE.Box3().setFromObject(root);
	const size = box.getSize(new THREE.Vector3());
	const limit = { x: slot.bounds.max.x - slot.bounds.min.x, y: slot.bounds.max.y - slot.bounds.min.y, z: slot.bounds.max.z - slot.bounds.min.z };
	const over = (['x', 'y', 'z'] as const).filter((axis) => size[axis] > limit[axis] * 1.05);
	if (over.length) console.warn(`The model ${slot.id} is larger than its bounds on ${over.join(', ')}.`);
	if (Math.abs(box.min.y) > 0.01) console.warn(`The model ${slot.id} does not stand on the floor (its lowest point is ${box.min.y.toFixed(3)} m).`);
}
