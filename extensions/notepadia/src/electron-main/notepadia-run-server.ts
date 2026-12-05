import { inject, injectable } from '@theia/core/shared/inversify';
import { spawn } from 'child_process';
import * as path from 'path';
import { NotepadiaRunResult, NotepadiaRunService } from '../common/notepadia-run-protocol';
import { NotepadiaRunAuthorizer } from './run-command-authorizer';

const MAX_OUTPUT = 64 * 1024;
const TIMEOUT_MS = 30000;

/** Electron-main process boundary for Run commands. Every launch is authorized
 * here; renderer preferences and UI checks are not treated as security controls.
 */
@injectable()
export class NotepadiaRunServer implements NotepadiaRunService {

    constructor(
        @inject(NotepadiaRunAuthorizer) protected readonly authorizer: NotepadiaRunAuthorizer
    ) { }

    async run(command: string, cwd?: string): Promise<NotepadiaRunResult> {
        const workingDirectory = cwd ? path.resolve(cwd) : process.cwd();
        let approved: boolean;
        try {
            approved = await this.authorizer.authorize(command, workingDirectory);
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            return { launched: false, message: `Could not verify Run approval: ${reason}` };
        }
        if (!approved) {
            return { launched: false, message: 'The command was not approved.' };
        }
        return new Promise<NotepadiaRunResult>(resolve => {
            let settled = false;
            let output = '';
            const finish = (result: NotepadiaRunResult): void => {
                if (!settled) {
                    settled = true;
                    resolve(result);
                }
            };
            // The timeout is about reporting back to the renderer, not about the
            // process: a command like `npm start` is meant to keep running after
            // the dialog is gone, so the child is deliberately left alone.
            const timer = setTimeout(
                () => finish({ launched: true, message: output.trim() || 'The command is still running.' }),
                TIMEOUT_MS);
            try {
                const child = spawn(command, { shell: true, cwd: workingDirectory, windowsHide: true });
                const collect = (chunk: unknown): void => {
                    if (output.length < MAX_OUTPUT) {
                        output = (output + String(chunk)).slice(0, MAX_OUTPUT);
                    }
                };
                child.stdout?.on('data', collect);
                child.stderr?.on('data', collect);
                child.on('error', error => {
                    clearTimeout(timer);
                    finish({ launched: false, message: error.message });
                });
                child.on('close', code => {
                    clearTimeout(timer);
                    finish({ launched: true, code: code ?? undefined, message: output.trim() || undefined });
                });
            } catch (error) {
                clearTimeout(timer);
                finish({ launched: false, message: error instanceof Error ? error.message : String(error) });
            }
        });
    }

    async clearApprovals(): Promise<void> {
        await this.authorizer.clearApprovals();
    }
}
