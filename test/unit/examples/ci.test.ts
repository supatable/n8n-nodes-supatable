import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { readPackageFile } from '../../helpers/source.mts';

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Job = { needs?: string; permissions?: Record<string, string>; steps: Step[] };
type Workflow = {
	on: Record<string, unknown>;
	permissions: Record<string, string>;
	jobs: Record<string, Job>;
};

const read = (file: string) => readPackageFile(`.github/workflows/${file}`);
const workflow = (file: string) => parse(read(file)) as Workflow;
const commands = (job?: Job) => (job?.steps ?? []).flatMap(({ run }) => run ?? []);

describe.each(['ci.yml', 'publish.yml'])('%s', (file) => {
	const { permissions, jobs } = workflow(file);
	const steps = Object.values(jobs).flatMap((job) => job.steps);

	it('pins every action to a commit', () => {
		const actions = steps.flatMap(({ uses }) => uses ?? []);
		expect(actions.length).toBeGreaterThan(0);
		expect(actions.filter((uses) => !/^[\w-]+\/[\w-]+@[\da-f]{40}$/.test(uses))).toEqual([]);
	});

	it('can only read the repository and stores no secret', () => {
		expect(permissions).toEqual({ contents: 'read' });
		expect(read(file)).not.toContain('secrets.');
	});

	it('runs only scripts that the package has, and none that needs the mock', () => {
		const { scripts } = JSON.parse(readPackageFile('package.json')) as {
			scripts: Record<string, string>;
		};
		const used = Object.values(jobs)
			.flatMap(commands)
			.flatMap((run) => /^npm (?:run )?(\S+)$/.exec(run)?.[1] ?? []);
		expect(used).toEqual(expect.arrayContaining(['lint', 'test', 'scan']));
		expect(used.filter((name) => !(name in scripts))).toEqual([]);
		expect(used).not.toContain('test:contract');
		expect(used).not.toContain('typecheck');
	});
});

describe('publishing', () => {
	const { on, jobs } = workflow('publish.yml');

	it('starts only with a tag that is a version', () => {
		expect(on).toEqual({ push: { tags: ['[0-9]+.[0-9]+.[0-9]+'] } });
		expect(commands(jobs.verify).join('\n')).toContain('GITHUB_REF_NAME');
	});

	it('comes after the checks and alone may ask for an identity', () => {
		expect(jobs.publish?.needs).toBe('verify');
		expect(jobs.publish?.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
		expect(jobs.verify?.permissions).toBeUndefined();
		expect(commands(jobs.publish)).toEqual(['npm ci --ignore-scripts', 'npm run release']);
	});
});
