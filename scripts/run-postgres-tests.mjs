import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const containerName = `catalyst-pg-tests-${randomUUID().slice(0, 8)}`;
const postgresImage = "postgres:17";
const postgresLabel = "catalyst-sql-test-runner";

function runDocker(args, { capture = false, allowFailure = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, {
      cwd: root,
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    if (capture) {
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => { stdout += chunk; });
      child.stderr.on("data", (chunk) => { stderr += chunk; });
    }
    child.once("error", (error) => {
      reject(new Error(`Docker is required for PostgreSQL tests: ${error.message}`));
    });
    child.once("close", (code) => {
      const result = { code: code ?? 1, stdout, stderr };
      if (result.code !== 0 && !allowFailure) {
        reject(new Error(`${stderr.trim() || `docker exited with code ${result.code}`}\n${stdout}`));
      } else {
        resolve(result);
      }
    });
  });
}

async function waitForPostgres() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const result = await runDocker([
      "exec", containerName, "pg_isready", "-q", "-U", "postgres", "-d", "postgres",
    ], { capture: true, allowFailure: true });
    if (result.code === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Timed out waiting for the disposable PostgreSQL 17 container.");
}

async function psql(database, file) {
  const pathInContainer = `/workspace/supabase/${file.replaceAll("\\", "/")}`;
  const result = await runDocker([
    "exec", "--env", `PGAPPNAME=${postgresLabel}`, containerName,
    "psql", "--username=postgres", "--no-psqlrc", "--quiet",
    "--set", "ON_ERROR_STOP=1",
    "--dbname", database, "--file", pathInContainer,
  ], { capture: true, allowFailure: true });
  if (result.code !== 0) {
    process.stderr.write(result.stdout);
    process.stderr.write(result.stderr);
    throw new Error(`PostgreSQL test command failed: ${file} (database ${database}).`);
  }
}

async function verifyGuardRejectsDefaultDatabase() {
  const result = await runDocker([
    "exec", "--env", `PGAPPNAME=${postgresLabel}`, containerName,
    "psql", "--username=postgres", "--no-psqlrc", "--quiet",
    "--set", "ON_ERROR_STOP=1", "--dbname", "postgres",
    "--file", "/workspace/supabase/tests/test_database_guard.sql",
  ], { capture: true, allowFailure: true });
  if (result.code === 0 || !result.stderr.includes("Refusing SQL tests outside the disposable local PostgreSQL 17 test harness")) {
    throw new Error("SQL safety guard did not clearly reject a non-test database.");
  }
  console.log("PASS safety guard rejects the default database");
}

async function runSuite(testFile, index) {
  const database = `catalyst_test_${String(index + 1).padStart(2, "0")}`;
  let created = false;
  try {
    await runDocker([
      "exec", containerName, "createdb", "--username=postgres", database,
    ], { capture: true });
    created = true;
    await psql(database, "tests/auth_stub.sql");

    const migrations = (await readdir(path.join(root, "supabase", "migrations")))
      .filter((file) => /^\d{4}_.+\.sql$/i.test(file))
      .sort();
    if (migrations.length === 0) {
      throw new Error("No numbered Supabase migrations were found.");
    }
    for (const migration of migrations) {
      await psql(database, `migrations/${migration}`);
    }
    await psql(database, `tests/${testFile}`);
    console.log(`PASS ${testFile}`);
  } finally {
    if (created) {
      await runDocker([
        "exec", containerName, "dropdb", "--username=postgres",
        "--if-exists", "--force", database,
      ], { capture: true, allowFailure: true });
    }
  }
}

let containerStarted = false;
try {
  const testFiles = (await readdir(path.join(root, "supabase", "tests")))
    .filter((file) => file.endsWith(".sql") &&
      file !== "auth_stub.sql" && file !== "test_database_guard.sql")
    .sort();
  if (testFiles.length === 0) throw new Error("No PostgreSQL integration test files were found.");

  await runDocker([
    "run", "--detach", "--name", containerName, "--network", "none",
    "--env", "POSTGRES_DB=postgres",
    "--env", "POSTGRES_HOST_AUTH_METHOD=trust",
    postgresImage,
  ], { capture: true });
  containerStarted = true;
  await waitForPostgres();
  await runDocker(["exec", containerName, "mkdir", "-p", "/workspace"], { capture: true });
  await runDocker(["cp", "supabase", `${containerName}:/workspace/supabase`], { capture: true });
  await verifyGuardRejectsDefaultDatabase();

  console.log(`PostgreSQL ${postgresImage}: running ${testFiles.length} isolated suites.`);
  for (const [index, testFile] of testFiles.entries()) {
    await runSuite(testFile, index);
  }
  console.log(`PostgreSQL integration tests: ${testFiles.length} passed, 0 failed.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "PostgreSQL tests failed.");
  process.exitCode = 1;
} finally {
  if (containerStarted) {
    await runDocker(["rm", "--force", "--volumes", containerName], {
      capture: true,
      allowFailure: true,
    });
  }
}
