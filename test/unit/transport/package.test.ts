import { describe, expect, it } from 'vitest';
import { API_BASE_URLS } from '../../../nodes/Supatable/transport/hosts';
import { importsOf, readPackageFile, releasedFiles } from '../../helpers/source.mts';

type Manifest = {
	dependencies?: object;
	peerDependencies: object;
	scripts: object;
	n8n: { strict: boolean; credentials: string[]; nodes: string[] };
};

const manifest = JSON.parse(readPackageFile('package.json')) as Manifest;

describe('the released package', () => {
	it('imports only n8n-workflow, crypto and its own files', () => {
		const files = releasedFiles();
		expect(files).toContain('nodes/Supatable/transport/request.ts');
		const others = files.flatMap((file) =>
			importsOf(file)
				.filter((name) => !/^(?:n8n-workflow|crypto|\.{1,2}\/.+)$/.test(name))
				.map((name) => `${file}: ${name}`),
		);
		expect(others).toEqual([]);
	});

	it('reads no environment and starts no timer', () => {
		const forbidden =
			/\bprocess\.|\bset(?:Timeout|Interval|Immediate)\b|\bglobalThis\b|\brequire\(/;
		expect(releasedFiles().filter((file) => forbidden.test(readPackageFile(file)))).toEqual([]);
	});

	it('has no dependencies, no install scripts and the strict rules of n8n', () => {
		expect(manifest.dependencies).toBeUndefined();
		expect(manifest.peerDependencies).toEqual({ 'n8n-workflow': '*' });
		expect(manifest.n8n.strict).toBe(true);
		expect(manifest.n8n.credentials).toEqual(['dist/credentials/SupatableApi.credentials.js']);
		const names = Object.keys(manifest.scripts);
		expect(names.filter((name) => /^(?:pre|post)?(?:install|prepare)$/.test(name))).toEqual([]);
	});

	it('sends keys only to the API of Supatable', () => {
		const ours = /^https:\/\/(?:[a-z]{2,8}\.)?api\.supatable\.co\/v1$/;
		expect(API_BASE_URLS.length).toBeGreaterThan(0);
		expect(API_BASE_URLS.filter((url) => !ours.test(url))).toEqual([]);
	});

	it('has the same mark for light and dark', () => {
		const [light, dark] = ['supatable', 'supatable.dark'].map((name) =>
			readPackageFile(`icons/${name}.svg`),
		);
		expect(light).toContain('fill="#1f1f1f"');
		expect(dark).toBe(light?.replace('fill="#1f1f1f"', 'fill="#f5f5f5"'));
	});
});
