import {collect} from './ingest.mjs'

// Public sources only. A CORS failure on one source never hides the other.
export async function quick(previous = []) {
  return collect(previous, true)
}
