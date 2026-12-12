import { onBeforeUnmount, ref } from 'vue'

export type NoteSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

export const NOTE_AUTOSAVE_DELAY_MS = 1200

/**
 * Saves text a moment after typing stops, one request at a time, and reports what happened so the
 * page can show "Saving / Saved / Not saved, retry". A change made while a save is running is saved
 * right after it, so the last words typed are never dropped.
 */
export function useNoteAutosave(save: (text: string) => Promise<boolean>, delayMs = NOTE_AUTOSAVE_DELAY_MS) {
  const status = ref<NoteSaveStatus>('idle')
  let timer: ReturnType<typeof setTimeout> | null = null
  let latest: string | null = null
  let running: Promise<void> | null = null

  async function run(): Promise<void> {
    // Typed again while saving: loop round and save the newer text too.
    while (latest !== null) {
      const text = latest
      latest = null
      status.value = 'saving'
      let ok = false
      try {
        ok = await save(text)
      } catch {
        ok = false
      }
      if (!ok) {
        latest ??= text
        status.value = 'error'
        return
      }
      if (latest === null) status.value = 'saved'
    }
  }

  function start() {
    running ??= run().finally(() => {
      running = null
    })
    return running
  }

  function schedule(text: string) {
    latest = text
    status.value = 'pending'
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void start()
    }, delayMs)
  }

  /** Saves any waiting change now; resolves true when everything typed is saved. */
  async function flush(): Promise<boolean> {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (running) await running
    if (latest !== null) await start()
    return status.value !== 'error' && latest === null
  }

  function retry() {
    if (latest !== null) void start()
  }

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
  })

  return { status, schedule, flush, retry }
}

/** Unsaved text kept in this browser, so a closed tab or lost connection does not lose a note. */
export function readNoteDraft(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeNoteDraft(key: string, text: string): void {
  try {
    if (text) localStorage.setItem(key, text)
    else localStorage.removeItem(key)
  } catch {
    // Private windows can refuse storage; the note still saves normally.
  }
}

export function clearNoteDraft(key: string): void {
  writeNoteDraft(key, '')
}
