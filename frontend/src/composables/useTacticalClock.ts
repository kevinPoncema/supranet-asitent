import { onMounted, onUnmounted, ref } from 'vue'

export function useTacticalClock() {
  const utcTime = ref('00:00:00 UTC')
  let timer: number | null = null

  function tick() {
    const now = new Date()
    const hh = String(now.getUTCHours()).padStart(2, '0')
    const mm = String(now.getUTCMinutes()).padStart(2, '0')
    const ss = String(now.getUTCSeconds()).padStart(2, '0')
    utcTime.value = `${hh}:${mm}:${ss} UTC`
  }

  onMounted(() => {
    tick()
    timer = window.setInterval(tick, 1000)
  })

  onUnmounted(() => {
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
  })

  return { utcTime }
}
