import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../', import.meta.url));

export const readPackageFile = (path: string): string => readFileSync(`${root}${path}`, 'utf8');

/** Source files that end up in the released package. */
export const releasedFiles = (): string[] =>
	['credentials', 'nodes'].flatMap((folder) =>
		readdirSync(`${root}${folder}`, { recursive: true, encoding: 'utf8' })
			.filter((name) => name.endsWith('.ts'))
			.map((name) => `${folder}/${name}`),
	);

/** Every module a file imports, by `import`, `export from`, `import()` or `require`. */
export const importsOf = (path: string): string[] =>
	ts.preProcessFile(readPackageFile(path), true, true).importedFiles.map((item) => item.fileName);
