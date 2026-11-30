/** CLI entry — `npm run wizard -- <command> ...` (see `cli.ts` for the commands). */
import { runCli } from "./cli";

const { exitCode, output } = runCli(process.argv.slice(2));
console.log(output);
process.exitCode = exitCode;
