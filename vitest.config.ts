import { defineConfig } from 'vitest/config';

const project = (name: string) => ({
	logLevel: 'error' as const,
	test: {
		name,
		environment: 'node',
		include: [`test/${name}/**/*.test.ts`],
		setupFiles: ['test/helpers/setup.mts'],
		testTimeout: 30_000,
		hookTimeout: 30_000,
	},
});

export default defineConfig({
	// n8n-workflow ships source maps without their sources, one warning for each of its files.
	logLevel: 'error',
	test: { projects: [project('unit'), project('contract')] },
});
