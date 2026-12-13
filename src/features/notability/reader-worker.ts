import { readNote } from "./read-note";
self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    self.postMessage({ note: readNote(new Uint8Array(event.data)) });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
