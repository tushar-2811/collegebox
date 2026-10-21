import { loadEnvConfig } from "@next/env";
import { deploymentProblems } from "../lib/security/deployment";

loadEnvConfig(process.cwd());
const problems = deploymentProblems();
if (problems.length) {
  process.stderr.write(`Deployment is not ready:\n${problems.map((problem) => `- ${problem}`).join("\n")}\n`);
  process.exitCode = 1;
} else process.stdout.write("Production configuration checks passed. Verify database setup, scheduler, isolation, backups, and college sign-off before release.\n");