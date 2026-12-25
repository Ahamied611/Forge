import { writeFileSync } from 'node:fs'

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']
const invert = (s: string) => [...s].map((b) => (b === '1' ? '0' : '1')).join('')
const reverse = (s: string) => [...s].reverse().join('')

export function ean13(code: string): string {
  const d = [...code].map(Number)
  const left = d.slice(1, 7).map((n, i) => (PARITY[d[0]][i] === 'L' ? L[n] : reverse(invert(L[n])))).join('')
  return `101${left}01010${d.slice(7).map((n) => invert(L[n])).join('')}101`
}

/** Writes an uncompressed video of the barcode on a light background. */
export function barcodeVideo(code: string, file: string, width = 640, height = 480) {
  const bars = ean13(code), scale = 4, x0 = (width - bars.length * scale) >> 1
  const y = Buffer.alloc(width * height, 225)
  for (let r = 120; r < 360; r++) for (let i = 0; i < bars.length; i++) if (bars[i] === '1') y.fill(25, r * width + x0 + i * scale, r * width + x0 + (i + 1) * scale)
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc((width * height) / 2, 128)])
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420mpeg2\n`), ...Array(10).fill(frame)]))
}
