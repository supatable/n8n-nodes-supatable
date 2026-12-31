import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateContract } from './contract/generate.mts';

const source = fileURLToPath(new URL('../../contract/openapi.v1.yaml', import.meta.url));
const target = fileURLToPath(new URL('../nodes/Supatable/generated/contract.ts', import.meta.url));

function fail(text: string): never {
	console.error(text);
	process.exit(1);
}

if (!existsSync(source)) {
	fail(`${source} is missing. Only the repository that holds the contract can run this.`);
}
const text = await generateContract(readFileSync(source, 'utf8'));
if (!process.argv.includes('--check')) {
	writeFileSync(target, text);
	console.log(`Wrote ${target}`);
} else if (!existsSync(target) || readFileSync(target, 'utf8') !== text) {
	fail('generated/contract.ts does not match the contract. Run "npm run contract:generate".');
} else {
	console.log('generated/contract.ts matches the contract.');
}
