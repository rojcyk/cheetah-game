export const PERIODS = [
  { start: 5.5, name: 'Dawn' },
  { start: 7, name: 'Morning' },
  { start: 11, name: 'Midday' },
  { start: 14, name: 'Afternoon' },
  { start: 17, name: 'Golden Hour' },
  { start: 18.5, name: 'Dusk' },
  { start: 19.5, name: 'Night' },
]
export class DayClock {
  hour = 17.45
  get period() {
    return PERIODS.findLast((p) => p.start <= this.hour)?.name ?? 'Night'
  }
  get daylight() {
    return this.hour >= 5.5 && this.hour < 19
  }
  get time() {
    const minutes = Math.floor(this.hour * 60)
    return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':')
  }
  update(dt: number) {
    this.hour = (this.hour + dt / 60) % 24
  }
  skip() {
    this.hour = [6.25, 9, 12, 15, 17.45, 18.7, 22].find((hour) => hour > this.hour + 0.01) ?? 6.25
  }
}
