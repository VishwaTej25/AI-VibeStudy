import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import fs from 'node:fs'
import path from 'node:path'

interface SocialUser {
  uid: string
  fullName: string
  email?: string
  collegeName?: string
  photoUrl?: string
  xp: number
  streak: number
}

interface SocialRequest {
  fromUid: string
  toUid: string
  status: 'pending' | 'accepted'
  createdAt: number
}

interface SocialMessage {
  id: string
  fromUid: string
  toUid: string
  text: string
  createdAt: number
}

function smartStudySocialPlugin(): Plugin {
  const dbPath = path.resolve(process.cwd(), '.social-db.json')
  const users = new Map<string, SocialUser>()
  const requests: SocialRequest[] = []
  const messages: SocialMessage[] = []

  try {
    if (fs.existsSync(dbPath)) {
      const saved = JSON.parse(fs.readFileSync(dbPath, 'utf-8'))
      ;(saved.users || []).forEach((u: SocialUser) => users.set(u.uid, u))
      if (Array.isArray(saved.requests)) requests.push(...saved.requests)
      if (Array.isArray(saved.messages)) messages.push(...saved.messages)
    }
  } catch {
    // Ignore corrupt cache
  }

  const persist = () => {
    try {
      fs.writeFileSync(
        dbPath,
        JSON.stringify({ users: Array.from(users.values()), requests, messages }, null, 2)
      )
    } catch {
      // Ignore write errors
    }
  }

  return {
    name: 'smartstudy-social-api',
    configureServer(server) {
      const basePath = process.env.VITE_BASE_PATH || "/AI-VibeStudy/";
      const socialRoute = `${basePath.replace(/\/$/, "")}/api/social`;
      server.middlewares.use(socialRoute, (req, res, next) => {
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              users: Array.from(users.values()),
              requests,
              messages,
            })
          )
          return
        }

        if (req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', () => {
            try {
              const payload = JSON.parse(body || '{}')
              if (payload.action === 'register' && payload.user?.uid) {
                users.set(payload.user.uid, payload.user)
              } else if (payload.action === 'request' && payload.fromUid && payload.toUid) {
                const exists = requests.find(
                  (r) =>
                    (r.fromUid === payload.fromUid && r.toUid === payload.toUid) ||
                    (r.fromUid === payload.toUid && r.toUid === payload.fromUid)
                )
                if (!exists) {
                  requests.push({
                    fromUid: payload.fromUid,
                    toUid: payload.toUid,
                    status: 'pending',
                    createdAt: Date.now(),
                  })
                }
              } else if (payload.action === 'accept' && payload.fromUid && payload.toUid) {
                const reqItem = requests.find(
                  (r) => r.fromUid === payload.fromUid && r.toUid === payload.toUid
                )
                if (reqItem) reqItem.status = 'accepted'
              } else if (payload.action === 'decline' && payload.fromUid && payload.toUid) {
                const idx = requests.findIndex(
                  (r) =>
                    (r.fromUid === payload.fromUid && r.toUid === payload.toUid) ||
                    (r.fromUid === payload.toUid && r.toUid === payload.fromUid)
                )
                if (idx >= 0) requests.splice(idx, 1)
              } else if (payload.action === 'message' && payload.message) {
                messages.push(payload.message)
              }

              persist()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true }))
            } catch {
              res.statusCode = 400
              res.end(JSON.stringify({ ok: false }))
            }
          })
          return
        }

        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), smartStudySocialPlugin()],
  base: process.env.VITE_BASE_PATH || "/AI-VibeStudy/",
})
