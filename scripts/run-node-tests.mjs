import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");

function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(command)} exited with code ${code ?? "unknown"}.`));
    });
  });
}

async function availablePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Could not allocate a local port for the browser tests.");
  }
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  return address.port;
}

async function waitForServer(url, serverProcess) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (serverProcess.startError) {
      throw new Error(`Could not start the production test server: ${serverProcess.startError.message}`);
    }
    if (serverProcess.exitCode !== null) {
      throw new Error(`Production test server exited with code ${serverProcess.exitCode}.`);
    }
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // The server is not ready to accept the local browser test yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Timed out waiting for the local production server.");
}

function localBrowserUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("CATALYST_BROWSER_TEST_URL must use a loopback HTTP address.");
  }
  return url.href;
}

let serverProcess;
try {
  let browserTestUrl = process.env.CATALYST_BROWSER_TEST_URL;
  if (browserTestUrl) {
    browserTestUrl = localBrowserUrl(browserTestUrl);
  } else {
    if (!existsSync(path.join(root, ".next", "BUILD_ID"))) {
      throw new Error("Build the app before running tests: npm run build.");
    }
    if (!existsSync(nextCli)) {
      throw new Error("Next.js is not installed. Run npm ci first.");
    }
    const port = await availablePort();
    browserTestUrl = `http://127.0.0.1:${port}`;
    serverProcess = spawn(process.execPath, [
      nextCli, "start", "--hostname", "127.0.0.1", "--port", String(port),
    ], {
      cwd: root,
      env: process.env,
      stdio: "inherit",
      windowsHide: true,
    });
    serverProcess.once("error", (error) => { serverProcess.startError = error; });
    await waitForServer(browserTestUrl, serverProcess);
  }

  await run(process.execPath, ["--test"], {
    ...process.env,
    CATALYST_BROWSER_TEST_URL: browserTestUrl,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : "Node test execution failed.");
  process.exitCode = 1;
} finally {
  if (serverProcess && serverProcess.exitCode === null) {
    await new Promise((resolve) => {
      const timeout = setTimeout(() => {
        serverProcess.kill("SIGKILL");
        resolve();
      }, 5_000);
      serverProcess.once("close", () => {
        clearTimeout(timeout);
        resolve();
      });
      serverProcess.kill("SIGTERM");
    });
  }
}
