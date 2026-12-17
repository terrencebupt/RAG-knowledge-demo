import { test as base, expect } from '@playwright/test'
export const test = base.extend<{ audit: void }>({
  audit: [
    async ({ context, baseURL }, use) => {
      const errors: string[] = []
      context.on('page', (p) => {
        p.on('pageerror', (e) => errors.push(e.message))
        p.on('console', (msg) => {
          if (msg.type() === 'error') errors.push(msg.text())
        })
        p.on('websocket', (ws) => errors.push(ws.url()))
      })
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === baseURL || ['data:', 'blob:', 'about:'].includes(url.protocol))
          return route.continue()
        errors.push(url.href)
        return route.abort()
      })
      await use()
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
