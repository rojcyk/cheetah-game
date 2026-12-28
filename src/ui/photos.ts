import { withinCamp } from '../game/camp.ts'
import type { DayClock } from '../game/clock.ts'
import type { Player } from '../game/player.ts'
import { lakeDistance } from '../game/terrain.ts'
import type { Subject } from '../render/subjects.ts'

export interface Photograph {
  taken: number
  time: string
  period: string
  place: string
  weather: string
  zoom: number
  subjects: Subject[]
  image: Blob
}

function locationName(player: Player) {
  if (player.dungeon) return 'Torchlight Hollow'
  if (player.inTent) return 'Inside the tent'
  if (player.camp && withinCamp(player.focus, player.camp)) return 'Campsite'
  const { x, z } = player.focus
  return lakeDistance(x, z) < 1.6 ? 'Watering hole' : 'Acacia savanna'
}

export function fieldNotes(player: Player, clock: DayClock, weather: string) {
  return { taken: Date.now(), time: clock.time, period: clock.period, place: locationName(player), weather }
}

// Read only keys when opening the book. Even after hundreds of photos,
// only the current page needs to keep its full-resolution JPEG in memory.
export class PhotoStore {
  private database?: Promise<IDBDatabase>

  private open() {
    this.database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('acacia.photos', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('photos', { autoIncrement: true })
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onclose = db.onversionchange = () => {
          this.database = undefined
          db.close()
        }
        resolve(db)
      }
    }).catch((error: unknown) => {
      this.database = undefined
      throw error
    })
    return this.database
  }

  private async transact<R>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<R>) {
    const db = await this.open()
    return new Promise<R>((resolve, reject) => {
      const tx = db.transaction('photos', mode)
      const request = run(tx.objectStore('photos'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  }
  save(photo: Photograph) {
    return this.transact('readwrite', (store) => store.add(photo))
  }
  async list() {
    const keys = await this.transact('readonly', (store) => store.getAllKeys())
    return keys.reverse()
  }
  get(key: IDBValidKey): Promise<Photograph | undefined> {
    return this.transact('readonly', (store) => store.get(key))
  }
  clear() {
    return this.transact('readwrite', (store) => store.clear())
  }
  remove(key: IDBValidKey) {
    return this.transact('readwrite', (store) => store.delete(key))
  }
}
