// Opening .cdc files (and zips of them) from outside the app: a double-click
// in Explorer or Finder, "Open with", or a file dragged onto the app icon.
//
// Windows and Linux pass the path on the command line (process.argv on first
// launch, the 'second-instance' event when the app is already running). macOS
// sends 'open-file', which can fire before the app is ready.
//
// Paths are queued here and read only when the renderer asks for them, so a
// file opened before sign-in is imported right after sign-in.
import fs from 'node:fs'
import path from 'node:path'

export const OPENABLE_EXTENSIONS = ['.cdc', '.zip']
/** Same per-file cap as uploads on the server. */
export const MAX_OPEN_BYTES = 100 * 1024 * 1024
const MAX_QUEUED = 50

export interface OpenedFile {
  name: string
  data: ArrayBuffer
}

const queue: string[] = []

export function isOpenablePath(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string' || !candidate || candidate.startsWith('-')) return false
  return OPENABLE_EXTENSIONS.includes(path.extname(candidate).toLowerCase())
}

/** Adds the openable paths from a list (argv or one path); returns how many were added. */
export function queueOpenPaths(candidates: unknown[]): number {
  let added = 0
  for (const candidate of candidates) {
    if (!isOpenablePath(candidate)) continue
    const resolved = path.resolve(candidate)
    if (queue.includes(resolved) || queue.length >= MAX_QUEUED) continue
    queue.push(resolved)
    added++
  }
  return added
}

export function hasPendingFiles(): boolean {
  return queue.length > 0
}

/** Reads and clears the queue. Skips anything missing, not a regular file, or too large. */
export function takePendingFiles(): { files: OpenedFile[]; skipped: string[] } {
  const paths = queue.splice(0, queue.length)
  const files: OpenedFile[] = []
  const skipped: string[] = []
  for (const filePath of paths) {
    const name = path.basename(filePath)
    try {
      const stat = fs.statSync(filePath)
      if (!stat.isFile() || stat.size > MAX_OPEN_BYTES) {
        skipped.push(name)
        continue
      }
      const buffer = fs.readFileSync(filePath)
      files.push({ name, data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer })
    } catch {
      skipped.push(name)
    }
  }
  return { files, skipped }
}
