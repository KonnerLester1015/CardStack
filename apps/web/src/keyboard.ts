// Phones draw the on-screen keyboard over the page without resizing it. While it is open, publish
// the area still visible so sheets and the app shell can fit inside it.
export function trackKeyboard() {
  const view = window.visualViewport
  if (!view) return
  const root = document.documentElement
  const update = () => {
    const height = root.clientHeight
    // Browser toolbars take less than this; pinch zoom also shrinks the view but is not a keyboard.
    const open = height - view.height > 120 && Math.abs(view.scale - 1) < 0.01
    root.toggleAttribute("data-keyboard", open)
    const set = (name: string, value: number) =>
      open ? root.style.setProperty(name, value + "px") : root.style.removeProperty(name)
    set("--visible", view.height)
    set("--above", view.offsetTop)
    set("--covered", Math.max(0, height - view.height - view.offsetTop))
    return open
  }
  view.addEventListener("scroll", update)
  view.addEventListener("resize", () => {
    if (!update()) return
    // Fitting the sheet can move the field being typed in out of its scroll area.
    const field = document.activeElement
    if (field?.matches("input, textarea")) field.scrollIntoView({ block: "nearest" })
  })
}
