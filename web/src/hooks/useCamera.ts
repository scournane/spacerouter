import { useEffect, useRef, useState } from 'react'

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let cancelled = false
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(s => {
        if (cancelled) return s.getTracks().forEach(t => t.stop())
        stream = s
        const video = videoRef.current
        if (video) {
          video.srcObject = s
          video.play().catch(() => {})
        }
      })
      .catch(e => setError((e as Error).message))
    const video = videoRef.current
    const onPlaying = () => {
      setReady(true)
      setError(null)
    }
    video?.addEventListener('playing', onPlaying)
    return () => {
      video?.removeEventListener('playing', onPlaying)
      cancelled = true
      stream?.getTracks().forEach(t => t.stop())
    }
  }, [])

  // A picture dropped or pasted onto the camera view stands in for the live video until cleared.
  const pictureRef = useRef<HTMLImageElement | null>(null)
  const [picture, setPictureUrl] = useState<string | null>(null)
  function setPicture(file: File | null) {
    if (picture) URL.revokeObjectURL(picture)
    if (!file) {
      pictureRef.current = null
      return setPictureUrl(null)
    }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      pictureRef.current = img
      setPictureUrl(url)
    }
    img.src = url
  }

  // A downscaled JPEG still (of the picture if one is shown), or null if the camera isn't running.
  function grabFrame(maxWidth = 1024): string | null {
    const img = pictureRef.current
    const video = videoRef.current
    const src: CanvasImageSource | null = img ?? (video?.videoWidth ? video : null)
    if (!src) return null
    const w = img ? img.naturalWidth : video!.videoWidth
    const h = img ? img.naturalHeight : video!.videoHeight
    const scale = Math.min(1, maxWidth / w)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    canvas.getContext('2d')!.drawImage(src, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  }

  return { videoRef, error, ready, grabFrame, picture, setPicture }
}
