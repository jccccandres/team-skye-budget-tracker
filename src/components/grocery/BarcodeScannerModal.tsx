import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Modal } from '../ui/Modal'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, TextInput } from '../ui/FormField'
import { PrimaryButton } from '../ui/PageHeader'

interface Props { onBarcode: (barcode: string) => void; onCancel: () => void }

type BarcodeDetectorInstance = { detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>> }
declare global { interface Window { BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorInstance } }

export function BarcodeScannerModal({ onBarcode, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const animationRef = useRef<number | null>(null)
  const [manual, setManual] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let stopped = false
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera scanning is unavailable. Enter the barcode manually.')
        return
      }
      if (!window.BarcodeDetector) {
        setError('Camera barcode detection is not supported here. Enter the barcode manually.')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return }
        streamRef.current = stream
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play() }
        const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] })
        const scan = async () => {
          if (stopped || !videoRef.current) return
          try {
            const results = await detector.detect(videoRef.current)
            const barcode = results[0]?.rawValue?.trim()
            if (barcode) { onBarcode(barcode); return }
          } catch { /* keep scanning */ }
          animationRef.current = requestAnimationFrame(() => void scan())
        }
        void scan()
      } catch (cameraError) {
        setError(cameraError instanceof Error ? cameraError.message : 'Unable to access the camera.')
      }
    }
    void start()
    return () => {
      stopped = true
      if (animationRef.current) cancelAnimationFrame(animationRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [onBarcode])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!manual.trim()) return
    onBarcode(manual.trim())
  }

  return (
    <Modal title="Scan barcode" onClose={onCancel}>
      <div className="space-y-4">
        <video ref={videoRef} muted playsInline className="aspect-video w-full rounded-lg bg-black object-cover" />
        {error && <ErrorAlert message={error} />}
        <form onSubmit={submit} className="space-y-3">
          <FormField label="Or enter barcode manually" htmlFor="barcode-manual">
            <TextInput id="barcode-manual" value={manual} onChange={(event) => setManual(event.target.value)} placeholder="Barcode number" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button>
            <PrimaryButton type="submit" disabled={!manual.trim()}>Use barcode</PrimaryButton>
          </div>
        </form>
      </div>
    </Modal>
  )
}
