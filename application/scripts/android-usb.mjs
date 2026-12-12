import { execFile } from "node:child_process";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";

const port = Number(process.argv[2] ?? "8080");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Provide the local backend port, for example: npm run android:usb -- 8082");
}

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const executable = process.platform === "win32" ? "adb.exe" : "adb";
const adb = sdk ? join(sdk, "platform-tools", executable) : executable;
const endpoint = `tcp:${port}`;
const exec = promisify(execFile);

function runAdb(args) {
  return exec(adb, args, { timeout: 5_000, windowsHide: true });
}

await runAdb(["start-server"]);
let connected = false;
console.log(`Waiting for an authorized USB device. Backend: ${endpoint}`);

for (;;) {
  try {
    const { stdout } = await runAdb(["-d", "reverse", "--list"]);
    const forwarded = stdout.split("\n").some((line) => {
      const [, device, host] = line.trim().split(/\s+/);
      return device === endpoint && host === endpoint;
    });
    if (!forwarded) {
      await runAdb(["-d", "reverse", endpoint, endpoint]);
      console.log(`Restored USB forwarding for ${endpoint}`);
    }
    connected = true;
  } catch {
    if (connected) console.log("USB connection lost. Waiting for the device to reconnect.");
    connected = false;
  }
  await setTimeout(2_000);
}
