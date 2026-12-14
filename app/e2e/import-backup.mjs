import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

// Keep the original input. A new sheet's empty input cannot finish this import.
export async function importBackup(page, file, successText, { timeout = 30000, prefix = "many-" } = {}) {
  const input = await page.locator(".sheet.in .hidden-file").elementHandle();
  assert.ok(input, "Backup input is missing");
  const started = Date.now();
  try {
    await input.setInputFiles(file);
    try {
      // The handler clears this input after its read/write promise settles.
      // Poll independently of animation frames on a busy software renderer.
      await page.waitForFunction(el => el.isConnected && el.files.length === 0, input, { timeout, polling: 100 });
    } catch (cause) {
      const observed = await page.evaluate(({ input, prefix }) => ({
        inputConnected: input.isConnected,
        pendingFile: input.files[0]?.name ?? null,
        toast: document.querySelector(".toast")?.textContent ?? null,
        imported: window.__bodymap.records().filter(r => r.id.startsWith(prefix)).length,
        total: window.__bodymap.records().length,
      }), { input, prefix }).catch(error => ({ diagnosticError: String(error) }));
      throw new Error(`Backup import did not settle within ${timeout} ms (${Date.now() - started} ms elapsed): ${JSON.stringify(observed)}`, { cause });
    }
    // The failure path also clears the input. Completion alone is insufficient.
    assert.equal(await page.locator(".toast").textContent(), successText, "Backup settled without the expected success message");
    return Date.now() - started;
  } finally {
    await input.dispose();
  }
}

export function assertRecordsEqual(actual, expected, label) {
  assert.equal(actual.length, expected.length, `${label}: exact record count`);
  const order = rows => [...rows].sort((a, b) => a.id.localeCompare(b.id));
  const a = order(actual), e = order(expected);
  const mismatches = a.filter((r, i) => !isDeepStrictEqual(r, e[i])).map(r => r.id);
  assert.equal(mismatches.length, 0, `${label}: IDs or nested content differ at ${mismatches.slice(0, 3).join(", ")}`);
}

// Read the committed store, separately from the application's in-memory state.
export const storedRecords = page => page.evaluate(() => new Promise((resolve, reject) => {
  const request = indexedDB.open("bodymap", 1);
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const transaction = db.transaction("records", "readonly");
    const read = transaction.objectStore("records").getAll();
    transaction.oncomplete = () => { db.close(); resolve(read.result); };
    transaction.onabort = transaction.onerror = () => { db.close(); reject(transaction.error); };
  };
}));
