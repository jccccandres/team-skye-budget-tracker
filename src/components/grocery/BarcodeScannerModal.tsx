import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Modal } from '../ui/Modal'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, TextInput } from '../ui/FormField'
import { PrimaryButton } from '../ui/PageHeader'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'

interface Props { onBarcode: (barcode: string) => void; onCancel: () => void }

export function BarcodeScannerModal({ onBarcode, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const controlsRef = useRef<IScannerControls | null>(null)
  const onBarcodeRef = useRef(onBarcode)
  const [manual, setManual] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { onBarcodeRef.current = onBarcode }, [onBarcode])

  useEffect(() => {
    let stopped = false

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera scanning is unavailable. Enter the barcode manually.')
        return
      }
      if (!videoRef.current) return

      try {
        const reader = new BrowserMultiFormatReader()
        controlsRef.current = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          videoRef.current,
          (result) => {
            if (stopped) return
            const barcode = result?.getText().trim()
            if (barcode) {
              stopped = true
              controlsRef.current?.stop()
              onBarcodeRef.current(barcode)
            }
          },
        )
      } catch (cameraError) {
        setError(
          cameraError instanceof Error
            ? `Unable to start the camera: ${cameraError.message}`
            : 'Unable to start the camera. Enter the barcode manually.',
        )
      }
    }

    void start()
    return () => {
      stopped = true
      controlsRef.current?.stop()
      controlsRef.current = null
    }
  }, [])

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
            <button type="button" onClick={onCancel} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button>
            <PrimaryButton type="submit" className="min-h-11 rounded-xl px-5 shadow-sm" disabled={!manual.trim()}>Use barcode</PrimaryButton>
          </div>
        </form>
      </div>
    </Modal>
  )
}
