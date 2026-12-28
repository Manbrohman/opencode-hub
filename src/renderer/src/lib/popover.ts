// Small coordination helper so header/sidebar popovers (settings, run timer,
// working tree) never stack on top of each other: opening one closes the rest.
export type PopoverOwner = 'settings' | 'runtimer' | 'git'

const POPOVER_EVENT = 'hub:popover-open'

export function announcePopover(owner: PopoverOwner): void {
  window.dispatchEvent(new CustomEvent<PopoverOwner>(POPOVER_EVENT, { detail: owner }))
}

export function onOtherPopover(owner: PopoverOwner, close: () => void): () => void {
  const handler = (event: Event): void => {
    if ((event as CustomEvent<PopoverOwner>).detail !== owner) close()
  }
  window.addEventListener(POPOVER_EVENT, handler)
  return () => window.removeEventListener(POPOVER_EVENT, handler)
}
