// Model slots of the World (assetra.json) and how far each one is: placeholder, prompt, reference, raw or done.
// The state is never stored: it is read from which files exist (3D ITKP, docs/architecture).
// Usage: node tools/models/status.mjs
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const library = JSON.parse(readFileSync(join(root, 'assetra.json'), 'utf8'));
const workDir = library.production?.workDir ?? 'Art/Models';
const modelsDir = library.metadata?.properties?.assetra?.modelsDir ?? 'Assets/Models';
const idPattern = /^[a-z0-9-]+\/[a-z0-9-]+$/;
const MAX_MB = 7;
const problems = [];
const seen = new Set();
const rows = [];

for (const asset of library.assets) {
	if (asset.kind !== 'model') continue;
	if (!idPattern.test(asset.id)) problems.push(`${asset.id}: the id must be group/name in lowercase letters, digits and hyphens`);
	if (seen.has(asset.id)) problems.push(`${asset.id}: duplicate id`);
	seen.add(asset.id);
	if (!asset.production?.brief) problems.push(`${asset.id}: production.brief is missing`);
	const { min, max } = asset.bounds ?? {};
	if (!min || !max || min.y !== 0) problems.push(`${asset.id}: bounds must stand on the floor (min.y = 0)`);
	const size = asset.production?.textureSize;
	if (size && (size < 256 || size > 4096)) problems.push(`${asset.id}: textureSize must be 256 to 4096`);
	const work = join(root, workDir, asset.id);
	const file = join(root, modelsDir, `${asset.id}.glb`);
	const has = (name) => existsSync(join(work, name));
	let state = 'placeholder';
	if (has('prompt.txt')) state = 'prompt';
	if (has('reference.png')) state = 'reference';
	if (has('raw.glb')) state = 'raw';
	if (existsSync(file)) {
		state = 'done';
		if (!asset.source?.uri) problems.push(`${asset.id}: ${file} exists but source.uri is not set`);
		const mb = statSync(file).size / 1048576;
		if (mb > MAX_MB) problems.push(`${asset.id}: ${mb.toFixed(1)} MB is over ${MAX_MB} MB`);
	} else if (asset.source?.uri) problems.push(`${asset.id}: source.uri points to a file that does not exist`);
	rows.push({ id: asset.id, state, budget: asset.production?.budget ?? '-', texture: asset.production?.textureSize ?? '-' });
}

console.table(rows);
const done = rows.filter((row) => row.state === 'done').length;
console.log(`${done} of ${rows.length} models done.`);
if (problems.length) {
	console.error(problems.map((problem) => `- ${problem}`).join('\n'));
	process.exitCode = 1;
}
