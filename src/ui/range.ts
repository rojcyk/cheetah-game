// Use the slider's actual bounds for the filled track, including nonzero minima.
export function updateRange(input: HTMLInputElement, unit = '%') {
  const min = Number(input.min)
  const fraction = (Number(input.value) - min) / (Number(input.max) - min)
  input.style.setProperty('--level', fraction * 100 + '%')
  const text = input.value + unit
  input.setAttribute('aria-valuetext', text)
  document.getElementById(input.id + '-value')!.textContent = text
}
