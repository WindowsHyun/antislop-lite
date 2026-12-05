import { spawn } from "node:child_process";

/**
 * Run a CLI script whose stdout is piped to a reader that closes after the first
 * chunk, like `| head`. The caller must make the script print far more than a
 * pipe buffer holds (hundreds of KB), so it cannot finish writing before the
 * reader is gone. Resolves with { code, stderr, stdoutBytes }.
 */
export function runWithReaderClosingEarly(script, args, { timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let stdoutBytes = 0;
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdout.once("data", (chunk) => {
      stdoutBytes = chunk.length;
      child.stdout.destroy(); // close the read end while the child still has output to write
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("child did not exit after its stdout closed"));
    }, timeoutMs);
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr, stdoutBytes });
    });
  });
}
