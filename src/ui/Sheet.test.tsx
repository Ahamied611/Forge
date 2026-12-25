import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Sheet } from './kit.tsx'

// Measured on an iPhone 17 Pro Max with the keyboard up while the page behind the sheet is locked.
it('stays above the iPhone keyboard, and puts the page back when it closes with the keyboard up', () => {
  const view = Object.assign(new EventTarget(), { scale: 1, height: 956, offsetTop: 0 })
  vi.stubGlobal('visualViewport', view); vi.stubGlobal('innerHeight', 956); vi.stubGlobal('scrollY', 112)
  const scrollTo = vi.fn(); vi.stubGlobal('scrollTo', scrollTo)
  Object.defineProperty(document.documentElement, 'clientHeight', { value: 956, configurable: true })
  const { container, unmount } = render(<Sheet title="Food" onClose={() => {}}>x</Sheet>)
  Object.assign(view, { height: 543, offsetTop: 413 }); vi.stubGlobal('innerHeight', 759)
  view.dispatchEvent(new Event('resize'))
  expect(container.querySelector('dialog')!.style.marginBottom).toBe('0px')
  unmount()
  expect(scrollTo).toHaveBeenLastCalledWith(0, 112)
  vi.unstubAllGlobals()
})
