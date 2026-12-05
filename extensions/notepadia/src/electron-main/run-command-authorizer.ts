import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

export const NotepadiaRunAuthorizer = Symbol('NotepadiaRunAuthorizer');

export interface NotepadiaRunAuthorizer {
    authorize(command: string, cwd?: string): Promise<boolean>;
    clearApprovals(): Promise<void>;
}

export interface RunCommandApprovalPrompt {
    confirm(command: string, cwd: string): Promise<boolean>;
}

export interface RunCommandApprovalStore {
    has(key: string): Promise<boolean>;
    add(key: string): Promise<void>;
    clear(): Promise<void>;
}

/**
 * Stores only a digest of the exact command + working-directory pair. Approval
 * is scoped to that pair, so changing directories cannot reuse an approval for
 * a command that was confirmed somewhere else.
 */
export class FileRunCommandApprovalStore implements RunCommandApprovalStore {
    protected writeQueue: Promise<void> = Promise.resolve();

    constructor(protected readonly filePath: string) { }

    async has(key: string): Promise<boolean> {
        return (await this.read()).includes(key);
    }

    add(key: string): Promise<void> {
        const write = this.writeQueue.then(() => this.addNow(key));
        this.writeQueue = write.catch(() => undefined);
        return write;
    }

    clear(): Promise<void> {
        const write = this.writeQueue.then(async () => {
            await fs.rm(this.filePath, { force: true });
        });
        this.writeQueue = write.catch(() => undefined);
        return write;
    }

    protected async addNow(key: string): Promise<void> {
        const approvals = await this.read();
        if (approvals.includes(key)) {
            return;
        }
        approvals.push(key);
        await fs.mkdir(path.dirname(this.filePath), { recursive: true });
        const temporary = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
        try {
            await fs.writeFile(temporary, JSON.stringify(approvals), { encoding: 'utf8', mode: 0o600 });
            await fs.rename(temporary, this.filePath);
        } catch (error) {
            await fs.rm(temporary, { force: true }).catch(() => undefined);
            throw error;
        }
    }

    protected async read(): Promise<string[]> {
        try {
            const parsed: unknown = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
            return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : [];
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
                return [];
            }
            throw error;
        }
    }
}

export class RunCommandAuthorizer implements NotepadiaRunAuthorizer {
    protected readonly pending = new Map<string, Promise<boolean>>();
    protected generation = 0;
    protected clearing?: Promise<void>;

    constructor(
        protected readonly store: RunCommandApprovalStore,
        protected readonly prompt: RunCommandApprovalPrompt
    ) { }

    async authorize(command: string, cwd?: string): Promise<boolean> {
        if (typeof command !== 'string' || command.trim().length === 0) {
            return false;
        }
        if (this.clearing) {
            await this.clearing;
        }
        const generation = this.generation;
        const normalizedCwd = cwd ? path.resolve(cwd) : '';
        const key = createHash('sha256').update(command).update('\0').update(normalizedCwd).digest('hex');
        if (await this.store.has(key)) {
            return generation === this.generation;
        }
        const pending = this.pending.get(key);
        if (pending) {
            return pending;
        }
        const approval = this.requestApproval(key, command, normalizedCwd, generation);
        this.pending.set(key, approval);
        try {
            return await approval;
        } finally {
            this.pending.delete(key);
        }
    }

    async clearApprovals(): Promise<void> {
        this.generation++;
        const clearing = this.store.clear();
        this.clearing = clearing;
        try {
            await clearing;
        } finally {
            if (this.clearing === clearing) {
                this.clearing = undefined;
            }
        }
    }

    protected async requestApproval(key: string, command: string, cwd: string, generation: number): Promise<boolean> {
        if (!await this.prompt.confirm(command, cwd) || generation !== this.generation) {
            return false;
        }
        // Fail closed: an approval that cannot be persisted must not authorize
        // a launch that would silently lose its revocation boundary at restart.
        await this.store.add(key);
        return generation === this.generation;
    }
}
