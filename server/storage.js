import { createReadStream } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { BlobNotFoundError, del, head, issueSignedToken, presignUrl } from '@vercel/blob'

export const mediaTypes = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
}

function pathname(media) {
  return `outings/${media.outing_token}/${media.id}.${mediaTypes[media.mime]}`
}

export function createStorage({ mediaRoot, blobToken }) {
  if (mediaRoot) {
    const file = (media) => join(mediaRoot, media.id)
    return {
      async uploadUrl(media) {
        return `/api/app?op=uploadFile&outing=${media.outing_token}&id=${media.id}`
      },
      async put(media, bytes) {
        await mkdir(mediaRoot, { recursive: true })
        await writeFile(file(media), bytes)
      },
      async confirmed(media) {
        const info = await stat(file(media)).catch(() => null)
        return info?.size === media.size
      },
      async remove(files) {
        await Promise.all(files.map((media) => rm(file(media), { force: true })))
      },
      async read(media, range) {
        const headers = new Headers({ 'Content-Type': media.mime, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' })
        let start = 0
        let end = media.size - 1
        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range)
          if (match?.[1]) {
            start = Number(match[1])
            if (match[2]) end = Math.min(end, Number(match[2]))
          } else if (match?.[2]) {
            start = Math.max(0, media.size - Number(match[2]))
          } else {
            start = media.size
          }
          if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${media.size}` } })
          headers.set('Content-Range', `bytes ${start}-${end}/${media.size}`)
        }
        headers.set('Content-Length', end - start + 1)
        const stream = createReadStream(file(media), { start, end })
        return new Response(Readable.toWeb(stream), { headers, status: range ? 206 : 200 })
      },
    }
  }

  async function signedUrl(media, operation) {
    const path = pathname(media)
    const expiry = Date.now() + 5 * 60 * 1_000
    const signed = await issueSignedToken({ token: blobToken, pathname: path, operations: [operation], validUntil: expiry })
    const constraints = operation === 'put' ? {
      allowedContentTypes: [media.mime], maximumSizeInBytes: media.size,
    } : {}
    const { presignedUrl } = await presignUrl(signed, {
      pathname: path, operation, access: 'private', validUntil: expiry, ...constraints,
    })
    return presignedUrl
  }

  return {
    uploadUrl: (media) => signedUrl(media, 'put'),
    remove: (files) => del(files.map(pathname), { token: blobToken, abortSignal: AbortSignal.timeout(4000) }),
    async confirmed(media) {
      try {
        const info = await head(pathname(media), { token: blobToken })
        return info.size === media.size && info.contentType === media.mime
      } catch (error) {
        if (error instanceof BlobNotFoundError) return false
        throw error
      }
    },
    async read(media) {
      return new Response(null, { status: 307, headers: { Location: await signedUrl(media, 'get') } })
    },
  }
}
