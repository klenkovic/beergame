const root = document.documentElement
const system = matchMedia('(prefers-color-scheme: dark)')
const picker = document.querySelector<HTMLSelectElement>('#theme')!

export function setupTheme(redraw: (dark: boolean) => void) {
  function apply() {
    const dark = picker.value === 'system' ? system.matches : picker.value === 'dark'
    root.toggleAttribute('data-dark', dark)
    document.querySelector('meta[name=theme-color]')!.setAttribute('content', dark ? '#102824' : '#163e34')
    redraw(dark)
  }
  picker.value = root.dataset.theme ?? 'system'
  picker.onchange = () => {
    root.dataset.theme = picker.value
    apply()
    try {
      localStorage.setItem('beergame-theme', picker.value)
    } catch {
      // The selected theme still works if browser storage is disabled.
    }
  }
  system.addEventListener('change', apply)
  apply()
}
