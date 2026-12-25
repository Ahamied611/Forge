import { registerPlugin } from '@capacitor/core'
import { readLabel, type LabelFacts, type TextLine } from '../domain/label.ts'

const LabelReader = registerPlugin<{ read(o: { image: string }): Promise<{ lines: TextLine[] }> }>('LabelReader')
const LONGEST = 2400 // enough to read small print, small enough to hand over quickly

/** Reads a photo of a nutrition label on the phone itself. Null when there is no label in it. The photo is not kept or sent. */
export async function readLabelPhoto(photo: Blob): Promise<LabelFacts | null> {
  const bitmap = await createImageBitmap(photo), k = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) })
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height) // also turns a sideways photo upright
  bitmap.close()
  const { lines } = await LabelReader.read({ image: canvas.toDataURL('image/jpeg', 0.9).split(',')[1] })
  return readLabel(lines)
}
