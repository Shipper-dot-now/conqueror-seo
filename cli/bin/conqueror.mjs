#!/usr/bin/env node
import { CliError, main } from "../lib.mjs";

try {
  await main(process.argv.slice(2));
} catch (error) {
  if (error instanceof CliError) {
    if (error.message) process.stderr.write(`${error.message}\n`);
    process.exitCode = error.exitCode;
  } else {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exitCode = 1;
  }
}
