import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import type { Import, ImportCreate } from '../../generated/contract';
import { errorItem, nodeError } from '../../helpers/batch';
import { isLost, problemOf } from '../../helpers/errors';
import { apiRequest, idempotencyKey, isCancelled, WaitClock } from '../../transport';
import { hasEnded, withImports } from './hints';
import type { ImportPart, Waiting } from './parts';
import { CANCEL_HINT, checkCancelled, waitForEnd } from './wait';

export type { Waiting };

/**
 * Between two imports of one branch. The time of the person is only for the last import of a branch,
 * because the rows after an import can be sent only when it has ended.
 */
const SECONDS_BETWEEN = 1_800;

type Started = { part: ImportPart; job: Import };

const branchOf = ({ target: { path, qs } }: ImportPart) => JSON.stringify([path, qs]);

function isUncertain(error: unknown): boolean {
	const problem = problemOf(error);
	return problem !== undefined && (isLost(problem) || problem.code === 'idempotency_in_progress');
}

/** Every item of the import, so that n8n can go back from its output to each of them. */
const paired = (json: IDataObject, { itemIndexes }: ImportPart): INodeExecutionData => ({
	json,
	pairedItem: itemIndexes.map((item) => ({ item })),
});

/** Starts imports one after the other, because a branch takes only one at a time. */
export class ImportSender {
	readonly #started: Started[] = [];
	readonly #outputs = new Map<ImportPart, INodeExecutionData>();
	readonly #stalled = new Map<string, string>();
	#posting?: ImportPart;

	constructor(
		private readonly ctx: IExecuteFunctions,
		private readonly parts: readonly ImportPart[],
	) {}

	/** The imports as they were last read. */
	get imports(): Import[] {
		return this.#started.map(({ job }) => job);
	}

	async run(): Promise<INodeExecutionData[]> {
		for (const [index, part] of this.parts.entries()) {
			try {
				checkCancelled(this.ctx, part.itemIndexes[0]);
				await this.#send(part, index);
			} catch (error) {
				const uncertain = this.#posting === part && isUncertain(error);
				this.#posting = undefined;
				const [itemIndex] = part.itemIndexes;
				const failure = nodeError(this.ctx.getNode(), error, itemIndex);
				const unsent = this.#unsentFrom(index, uncertain);
				if (isCancelled(this.ctx) || !this.ctx.continueOnFail()) {
					throw withImports(failure, this.imports, unsent);
				}
				const own = this.#started.filter((entry) => entry.part === part).map(({ job }) => job);
				withImports(failure, own, 0);
				this.#outputs.set(part, paired(errorItem(failure, itemIndex).json, part));
			}
		}
		return this.parts.flatMap((part) => this.#outputs.get(part) ?? []);
	}

	#unsentFrom(index: number, skipCurrent: boolean): number {
		return this.parts
			.slice(skipCurrent ? index + 1 : index)
			.filter((part) => !this.#started.some((entry) => entry.part === part))
			.reduce((sum, { rows }) => sum + rows.length, 0);
	}

	#isLastOnBranch(index: number): boolean {
		const branch = branchOf(this.parts[index]);
		return !this.parts.slice(index + 1).some((part) => branchOf(part) === branch);
	}

	async #send(part: ImportPart, index: number): Promise<void> {
		await this.#waitForBranch(part);
		const { itemIndexes, rows, target, waiting, fixedKey } = part;
		const [itemIndex] = itemIndexes;
		checkCancelled(this.ctx, itemIndex);
		const { path, qs } = target;
		const body: ImportCreate = { ...target.body, rows };
		const key = fixedKey ?? idempotencyKey(this.ctx, 'import.start', itemIndex, { path, qs, body });
		const clock = waiting.isWaiting ? new WaitClock(waiting.maxSeconds * 1000) : undefined;
		const request = {
			method: 'POST' as const,
			path,
			qs,
			body,
			idempotencyKey: key,
			cancelHint: CANCEL_HINT,
			// The import of somebody else on the same branch.
			...(clock && {
				clock,
				patience: {
					code: 'import_in_progress' as const,
					seconds: waiting.maxSeconds,
					check: () => checkCancelled(this.ctx, itemIndex),
					clock,
				},
			}),
		};
		this.#posting = part;
		const job = await apiRequest<Import>(this.ctx, { ...request, itemIndex, itemIndexes });
		this.#posting = undefined;
		const started: Started = { part, job };
		this.#started.push(started);
		if (clock && this.#isLastOnBranch(index)) await this.#finish(started, clock);
		this.#outputs.set(part, paired(started.job as unknown as IDataObject, part));
	}

	async #finish(started: Started, clock: WaitClock): Promise<void> {
		const [itemIndex] = started.part.itemIndexes;
		started.job = await waitForEnd(this.ctx, started.job, { clock, itemIndex });
	}

	#stalledError(jobId: string, itemIndex: number): NodeOperationError {
		return new NodeOperationError(this.ctx.getNode(), 'The import before this one has not ended', {
			description: `A table branch takes one import at a time, and ${jobId} still goes on after ${SECONDS_BETWEEN / 60} minutes. Send the other rows when it has ended.`,
			itemIndex,
		});
	}

	/** Waits for the import that this step started on the same branch before. */
	async #waitForBranch(part: ImportPart): Promise<void> {
		const branch = branchOf(part);
		const stalled = this.#stalled.get(branch);
		if (stalled !== undefined) throw this.#stalledError(stalled, part.itemIndexes[0]);
		const before = this.#started.filter((entry) => branchOf(entry.part) === branch).at(-1);
		if (!before || hasEnded(before.job)) return;
		await this.#finish(before, new WaitClock(SECONDS_BETWEEN * 1000));
		this.#outputs.set(before.part, paired(before.job as unknown as IDataObject, before.part));
		if (hasEnded(before.job)) return;
		this.#stalled.set(branch, before.job.id);
		throw this.#stalledError(before.job.id, part.itemIndexes[0]);
	}
}
