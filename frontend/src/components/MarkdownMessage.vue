<script setup lang="ts">
import { computed } from 'vue'
import DOMPurify from 'dompurify'
import { Marked } from 'marked'

const props = defineProps<{
  content: string
  streaming?: boolean
}>()

const md = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const safeLang = (lang || 'texto').replace(/[^a-zA-Z0-9_+-]/g, '')
      const escaped = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
      return `
        <div class="batnet-code-block my-3 rounded-sm border border-outline bg-surface-container-lowest overflow-hidden">
          <div class="flex items-center justify-between px-3 py-1 bg-surface-container border-b border-outline-variant text-[11px] font-mono text-on-surface-variant">
            <span class="uppercase">${safeLang}</span>
            <button type="button" data-copy-code class="px-2 py-0.5 rounded-sm border border-outline hover:border-primary text-primary cursor-pointer uppercase transition-colors">Copiar</button>
          </div>
          <pre class="p-3 overflow-x-auto text-[12.5px] leading-relaxed font-mono text-on-surface"><code>${escaped}</code></pre>
        </div>`
    },
    link({ href, text }) {
      const safeHref = /^https?:\/\/|^mailto:/i.test(href || '') ? href : '#'
      return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-primary underline decoration-primary/50 hover:text-on-primary-container">${text}</a>`
    },
  },
})

const renderedHtml = computed(() => {
  const raw = md.parse(props.content || '', { async: false }) as string
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ['target', 'rel', 'data-copy-code', 'type'],
  })
})

async function onClick(event: MouseEvent) {
  const btn = (event.target as HTMLElement)?.closest('[data-copy-code]') as HTMLButtonElement | null
  if (!btn) return
  const pre = btn.closest('.batnet-code-block')?.querySelector('pre code')
  if (!pre) return
  try {
    await navigator.clipboard.writeText(pre.textContent || '')
    const prev = btn.textContent
    btn.textContent = '¡Copiado!'
    window.setTimeout(() => {
      btn.textContent = prev || 'Copiar'
    }, 1400)
  } catch {
    btn.textContent = 'Error'
  }
}
</script>

<template>
  <div class="batnet-markdown font-body text-[14px] leading-[1.65] text-on-surface break-words" @click="onClick">
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div v-html="renderedHtml" />
    <span
      v-if="streaming"
      class="inline-block w-2 h-4 bg-primary align-middle ml-1 animate-pulse"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.batnet-markdown :deep(h1),
.batnet-markdown :deep(h2),
.batnet-markdown :deep(h3) {
  font-family: "Space Grotesk", sans-serif;
  color: #8ccff6;
  font-weight: 700;
  margin-top: 1em;
  margin-bottom: 0.45em;
  line-height: 1.3;
}
.batnet-markdown :deep(h1) { font-size: 1.25rem; }
.batnet-markdown :deep(h2) { font-size: 1.1rem; }
.batnet-markdown :deep(h3) { font-size: 1rem; color: #ffba48; }

.batnet-markdown :deep(p) {
  margin: 0.5em 0;
}
.batnet-markdown :deep(p:first-child) {
  margin-top: 0;
}
.batnet-markdown :deep(p:last-child) {
  margin-bottom: 0;
}

.batnet-markdown :deep(strong) {
  color: #f1f5f9;
  font-weight: 600;
}

.batnet-markdown :deep(ul),
.batnet-markdown :deep(ol) {
  margin: 0.5em 0;
  padding-left: 1.4em;
}
.batnet-markdown :deep(ul) { list-style-type: disc; }
.batnet-markdown :deep(ol) { list-style-type: decimal; }
.batnet-markdown :deep(li) { margin: 0.25em 0; }

.batnet-markdown :deep(:not(pre) > code) {
  font-family: "Space Mono", monospace;
  font-size: 0.86em;
  background: #141f2e;
  color: #8ccff6;
  padding: 0.12em 0.38em;
  border-radius: 3px;
  border: 1px solid #1e293b;
}

.batnet-markdown :deep(blockquote) {
  border-left: 3px solid #ffba48;
  padding-left: 0.85em;
  margin: 0.6em 0;
  color: #94a3b8;
}

.batnet-markdown :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 0.75em 0;
  font-size: 0.88em;
  display: block;
  overflow-x: auto;
}
.batnet-markdown :deep(th),
.batnet-markdown :deep(td) {
  border: 1px solid #1e293b;
  padding: 0.45em 0.7em;
  text-align: left;
}
.batnet-markdown :deep(th) {
  background: #0e1622;
  color: #8ccff6;
  font-family: "Space Mono", monospace;
  font-size: 0.82em;
  text-transform: uppercase;
}
.batnet-markdown :deep(hr) {
  border-color: #1e293b;
  margin: 0.9em 0;
}
</style>
